import mongoose from "mongoose";

export const EXPENSE_CATEGORIES = [
  "Seed",
  "Fertilizer",
  "Pesticide",
  "Labour",
  "Irrigation",
  "Transport",
  "Other",
];

const farmExpenseSchema = new mongoose.Schema(
  {
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Farmer ID is required"],
      index: true,
    },
    crop: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    date: {
      type: Date,
      required: [true, "Expense date is required"],
      default: Date.now,
    },
    category: {
      type: String,
      required: [true, "Expense category is required"],
      enum: {
        values: EXPENSE_CATEGORIES,
        message: `Category must be one of: ${EXPENSE_CATEGORIES.join(", ")}`,
      },
    },
    amount: {
      type: Number,
      required: [true, "Amount is required"],
      min: [0.01, "Amount must be greater than 0"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
    expectedProductionKg: {
      type: Number,
      default: 0,
      min: [0, "Expected production cannot be negative"],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

farmExpenseSchema.index({ farmerId: 1, crop: 1, date: -1 });

const FarmExpense =
  mongoose.models.FarmExpense || mongoose.model("FarmExpense", farmExpenseSchema);

export default FarmExpense;
