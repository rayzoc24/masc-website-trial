import mongoose, { Schema, type ObjectId } from "mongoose";
import { comparePassword, hashPassword } from "../utils/bcrypt";

export interface UserDocument extends mongoose.Document {
  _id: ObjectId;
  moodleID: string;
  password: string;

  name: string;
  year: string;
  division: string;
  department: string;
  role: string;

  registeredEvents: ObjectId[];
  likedBlogs: ObjectId[];
  comparePassword(value: string): Promise<boolean>;
}

const userSchema = new Schema<UserDocument>(
  {
    moodleID: {
      type: String,
      required: true,
      unique: true,
      maxLength: 8,
    },
    name: {
      type: String,
      required: true,
    },

    year: {
      type: String,
      required: true,
      enum: ["FE", "SE", "TE", "BE"],
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
      select: false,
    },
    division: {
      type: String,
      required: true,
      maxlength: 1,
    },
    department: {
      type: String,
      required: true,
      enum: ["DS", "AIML", "IT", "COMP", "CIVIL", "MECH"],
    },
    role: {
      type: String,
      required: true,
      enum: ["USER", "ORGANIZOR", "ADMIN"],
      default: "USER",
    },
    registeredEvents: [
      {
        type: Schema.Types.ObjectId,
        ref: "Event",
        default: [],
      },
    ],
    likedBlogs: [
      {
        type: Schema.Types.ObjectId,
        ref: "Blog",
        default: [],
      },
    ],
  },
  { timestamps: true },
);

userSchema.set("toJSON", {
  transform: (_doc, ret: any) => {
    delete ret.password;
    return ret;
  },
});

userSchema.set("toObject", {
  transform: (_doc, ret: any) => {
    delete ret.password;
    return ret;
  },
});

userSchema.pre("save", async function (next) {
  if (this.isModified("password")) {
    this.password = await hashPassword(this.password);
  } else {
    next();
  }
});

userSchema.methods.comparePassword = async function (pass: string) {
  return await comparePassword(pass, this.password);
};

export const User = mongoose.model<UserDocument>("User", userSchema);
