const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const ALL_DEPTS = [
  "Warehouse",
  "QC",
  "Store",
  "Repair",
  "ReadyToSell",
  "Purchase",
];

const defaultDepts = (role) => {
  if (role === "Admin") return ALL_DEPTS;
  if (ALL_DEPTS.includes(role)) return [role];
  return [];
};

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, trim: true },
    emailId: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: Number, required: true, unique: true },
    password: { type: String, required: true, select: false },
    typeOfUser: {
      type: String,
      enum: [
        "Admin",
        "Customer",
        "Warehouse",
        "QC",
        "Store",
        "Repair",
        "ReadyToSell",
        "Purchase",
      ],
      default: "Customer",
    },
    departments: {
      type: [String],
      enum: ALL_DEPTS,
      default: [],
    },
    wallet: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Auto-set departments on first create if not provided
userSchema.pre("save", async function () {
  if (this.isNew && this.departments.length === 0) {
    this.departments = defaultDepts(this.typeOfUser);
  }
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toAuthJSON = function () {
  return {
    username: this.username,
    typeOfUser: this.typeOfUser,
    phone: this.phone,
    emailId: this.emailId,
    wallet: this.wallet,
    departments: this.departments,
  };
};

module.exports = mongoose.model("User", userSchema);
