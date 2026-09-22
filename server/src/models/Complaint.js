import mongoose from "mongoose";

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    userName: {
      type: String,
      default: "",
    },
    userMobile: {
      type: String,
      default: "",
    },
    userRole: {
      type: String,
      default: "user",
    },
    category: {
      type: String,
      required: [true, "Complaint category is required."],
      enum: [
        "Order Problem",
        "Payment Problem",
        "Pickup Problem",
        "Delivery Problem",
        "Product/Quality Problem",
        "Account/Login Problem",
        "Technical Problem",
        "Other",
      ],
    },
    description: {
      type: String,
      required: [true, "Complaint description is required."],
      trim: true,
      minlength: [5, "Description must be at least 5 characters."],
      maxlength: [2000, "Description cannot exceed 2000 characters."],
    },
    orderId: {
      type: String,
      trim: true,
      default: "",
    },
    attachmentUrl: {
      type: String,
      default: "",
    },
    attachmentName: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      default: "Submitted",
      enum: ["Submitted", "Under Review", "In Progress", "Resolved", "Reopened", "Closed"],
    },
    supportResponse: {
      type: String,
      default: "",
    },
    resolutionNotes: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

complaintSchema.index({ userId: 1, createdAt: -1 });

complaintSchema.methods.toJSON = function () {
  const obj = this.toObject();
  obj.id = String(obj._id);
  return obj;
};

export default mongoose.models.Complaint || mongoose.model("Complaint", complaintSchema);
