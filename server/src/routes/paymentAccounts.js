import { Router } from "express";
import mongoose from "mongoose";
import PaymentAccount, { maskAccountNumber, maskUpi } from "../models/PaymentAccount.js";
import { authenticate } from "../middleware/auth.js";
import {
  createDevPaymentAccount,
  findDevPaymentAccountById,
  findDevPaymentAccountsByUser,
  updateDevPaymentAccount,
  deleteDevPaymentAccount,
} from "../models/DevPaymentAccountStore.js";

const router = Router();
router.use(authenticate);

// Standard Indian IFSC regex: 4 letters, '0', 6 alphanumeric
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
// Standard Indian UPI ID regex: alphanumeric/dots/dashes @ handle
const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9.\-_]{2,64}$/;

/**
 * GET /api/payment-accounts
 * List all active payment methods (bank accounts, UPI) for the authenticated user.
 * Strictly scoped to req.user._id. Returns masked sensitive data only.
 */
router.get("/", async (req, res) => {
  const userId = String(req.user._id || req.user.id);

  try {
    let accounts = [];

    if (mongoose.connection.readyState === 1) {
      const dbAccounts = await PaymentAccount.find({
        userId,
        status: { $ne: "archived" },
      })
        .sort({ isPrimary: -1, createdAt: -1 })
        .lean();

      accounts = (dbAccounts || []).map((acc) => {
        const a = { ...acc };
        a.id = String(a._id);
        if (a.accountType === "bank_account") {
          a.maskedAccountNumber = maskAccountNumber(a.accountNumber || a.accountNumberLast4);
          delete a.accountNumber;
        } else if (a.accountType === "upi") {
          a.maskedUpiId = a.maskedUpiId || maskUpi(a.upiId);
        }
        return a;
      });
    } else {
      accounts = findDevPaymentAccountsByUser(userId).map((a) => (a.toJSON ? a.toJSON() : a));
    }

    const primaryAccount = accounts.find((a) => a.isPrimary) || (accounts.length > 0 ? accounts[0] : null);

    return res.json({
      success: true,
      count: accounts.length,
      accounts,
      primaryAccount,
    });
  } catch (err) {
    console.error("Fetch payment accounts error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not fetch payment accounts." });
  }
});

/**
 * POST /api/payment-accounts
 * Add a new Bank Account or UPI payment method for the authenticated user.
 */
router.post("/", async (req, res) => {
  const userId = String(req.user._id || req.user.id);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { accountType, accountHolderName, accountNumber, ifscCode, bankName, branchName, upiId, isPrimary } = body;

  // 1. Validate Account Type
  if (!accountType || !["bank_account", "upi"].includes(accountType)) {
    return res.status(400).json({
      error: "invalid_account_type",
      message: "accountType must be either 'bank_account' or 'upi'.",
    });
  }

  // 2. Validate Bank Account Fields
  if (accountType === "bank_account") {
    if (!accountHolderName || String(accountHolderName).trim().length < 2) {
      return res.status(400).json({
        error: "invalid_name",
        message: "Account holder name must be at least 2 characters.",
      });
    }

    const cleanedAccNum = String(accountNumber || "").replace(/\s+/g, "");
    if (!cleanedAccNum || !/^\d{9,18}$/.test(cleanedAccNum)) {
      return res.status(400).json({
        error: "invalid_account_number",
        message: "Bank account number must be between 9 and 18 numeric digits.",
      });
    }

    const cleanedIfsc = String(ifscCode || "").trim().toUpperCase();
    if (!cleanedIfsc || !IFSC_REGEX.test(cleanedIfsc)) {
      return res.status(400).json({
        error: "invalid_ifsc",
        message: "Invalid IFSC code format (e.g. SBIN0001234, HDFC0000456).",
      });
    }

    if (!bankName || String(bankName).trim().length < 2) {
      return res.status(400).json({
        error: "invalid_bank_name",
        message: "Bank name is required.",
      });
    }
  }

  // 3. Validate UPI Fields
  if (accountType === "upi") {
    const cleanedUpi = String(upiId || "").trim().toLowerCase();
    if (!cleanedUpi || !UPI_REGEX.test(cleanedUpi)) {
      return res.status(400).json({
        error: "invalid_upi_id",
        message: "Invalid UPI ID format (e.g. name@oksbi, user@upi, merchant@paytm).",
      });
    }
  }

  try {
    let shouldBePrimary = Boolean(isPrimary);

    // If user has no existing active payment methods, default this to primary
    if (mongoose.connection.readyState === 1) {
      const existingCount = await PaymentAccount.countDocuments({ userId, status: { $ne: "archived" } });
      if (existingCount === 0) {
        shouldBePrimary = true;
      }
    } else {
      const existing = findDevPaymentAccountsByUser(userId);
      if (existing.length === 0) {
        shouldBePrimary = true;
      }
    }

    // If marked primary, unset primary on previous accounts
    if (shouldBePrimary && mongoose.connection.readyState === 1) {
      await PaymentAccount.updateMany({ userId }, { $set: { isPrimary: false } });
    }

    let savedAccount = null;

    if (mongoose.connection.readyState === 1) {
      const newDoc = new PaymentAccount({
        userId,
        accountType,
        accountHolderName: accountHolderName ? String(accountHolderName).trim() : undefined,
        accountNumber: accountNumber ? String(accountNumber).replace(/\s+/g, "") : undefined,
        accountNumberLast4: accountNumber ? String(accountNumber).replace(/\s+/g, "").slice(-4) : undefined,
        ifscCode: ifscCode ? String(ifscCode).trim().toUpperCase() : undefined,
        bankName: bankName ? String(bankName).trim() : undefined,
        branchName: branchName ? String(branchName).trim() : undefined,
        upiId: upiId ? String(upiId).trim().toLowerCase() : undefined,
        maskedUpiId: upiId ? maskUpi(String(upiId).trim().toLowerCase()) : undefined,
        isPrimary: shouldBePrimary,
        isVerified: false,
        verificationStatus: "unverified",
        status: "active",
      });

      await newDoc.save();
      savedAccount = newDoc.toJSON();
    } else {
      savedAccount = createDevPaymentAccount({
        userId,
        accountType,
        accountHolderName,
        accountNumber,
        ifscCode,
        bankName,
        branchName,
        upiId,
        isPrimary: shouldBePrimary,
        isVerified: false,
        verificationStatus: "unverified",
      });
      if (savedAccount.toJSON) savedAccount = savedAccount.toJSON();
    }

    return res.status(201).json({
      success: true,
      message: `${accountType === "bank_account" ? "Bank account" : "UPI ID"} added successfully.`,
      account: savedAccount,
    });
  } catch (err) {
    console.error("Create payment account error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not save payment account." });
  }
});

/**
 * PUT /api/payment-accounts/:id
 * Update an existing payment account owned by the authenticated user.
 */
router.put("/:id", async (req, res) => {
  const { id } = req.params;
  const userId = String(req.user._id || req.user.id);
  const body = req.body && typeof req.body === "object" ? req.body : {};

  try {
    let account = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        account = await PaymentAccount.findById(id);
      }
    } else {
      account = findDevPaymentAccountById(id);
    }

    if (!account) {
      return res.status(404).json({ error: "not_found", message: "Payment account not found." });
    }

    // Ownership check: user can only modify their own accounts
    if (String(account.userId) !== userId) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to update this payment account." });
    }

    // Field updates
    if (body.accountHolderName) account.accountHolderName = String(body.accountHolderName).trim();
    if (body.bankName) account.bankName = String(body.bankName).trim();
    if (body.branchName !== undefined) account.branchName = String(body.branchName).trim();
    if (body.ifscCode) {
      const cleanedIfsc = String(body.ifscCode).trim().toUpperCase();
      if (!IFSC_REGEX.test(cleanedIfsc)) {
        return res.status(400).json({ error: "invalid_ifsc", message: "Invalid IFSC code format." });
      }
      account.ifscCode = cleanedIfsc;
    }
    if (body.accountNumber) {
      const cleanedAcc = String(body.accountNumber).replace(/\s+/g, "");
      if (!/^\d{9,18}$/.test(cleanedAcc)) {
        return res.status(400).json({ error: "invalid_account_number", message: "Bank account number must be 9-18 digits." });
      }
      account.accountNumber = cleanedAcc;
      account.accountNumberLast4 = cleanedAcc.slice(-4);
    }
    if (body.upiId) {
      const cleanedUpi = String(body.upiId).trim().toLowerCase();
      if (!UPI_REGEX.test(cleanedUpi)) {
        return res.status(400).json({ error: "invalid_upi_id", message: "Invalid UPI ID format." });
      }
      account.upiId = cleanedUpi;
      account.maskedUpiId = maskUpi(cleanedUpi);
    }

    if (body.isPrimary !== undefined && Boolean(body.isPrimary)) {
      account.isPrimary = true;
      if (mongoose.connection.readyState === 1) {
        await PaymentAccount.updateMany({ userId, _id: { $ne: account._id } }, { $set: { isPrimary: false } });
      } else {
        for (const a of findDevPaymentAccountsByUser(userId)) {
          if (a.id !== id) a.isPrimary = false;
        }
      }
    }

    let updatedResult = null;
    if (mongoose.connection.readyState === 1 && account.save) {
      await account.save();
      updatedResult = account.toJSON();
    } else {
      updatedResult = updateDevPaymentAccount(id, body);
      if (updatedResult?.toJSON) updatedResult = updatedResult.toJSON();
    }

    return res.json({
      success: true,
      message: "Payment account updated successfully.",
      account: updatedResult,
    });
  } catch (err) {
    console.error("Update payment account error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not update payment account." });
  }
});

/**
 * DELETE /api/payment-accounts/:id
 * Remove / archive a payment method owned by the authenticated user.
 */
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  const userId = String(req.user._id || req.user.id);

  try {
    let account = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        account = await PaymentAccount.findById(id);
      }
    } else {
      account = findDevPaymentAccountById(id);
    }

    if (!account) {
      return res.status(404).json({ error: "not_found", message: "Payment account not found." });
    }

    // Ownership check
    if (String(account.userId) !== userId) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to delete this payment account." });
    }

    const wasPrimary = Boolean(account.isPrimary);

    if (mongoose.connection.readyState === 1) {
      await PaymentAccount.findByIdAndDelete(account._id);

      // If deleted account was primary, set another active account as primary
      if (wasPrimary) {
        const remaining = await PaymentAccount.find({ userId, status: { $ne: "archived" } }).sort({ createdAt: -1 });
        if (remaining.length > 0) {
          remaining[0].isPrimary = true;
          await remaining[0].save();
        }
      }
    } else {
      deleteDevPaymentAccount(id);
    }

    return res.json({
      success: true,
      message: "Payment account removed successfully.",
    });
  } catch (err) {
    console.error("Delete payment account error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not remove payment account." });
  }
});

/**
 * POST /api/payment-accounts/:id/set-primary
 * Mark the specified account as primary for the authenticated user.
 */
router.post("/:id/set-primary", async (req, res) => {
  const { id } = req.params;
  const userId = String(req.user._id || req.user.id);

  try {
    let account = null;

    if (mongoose.connection.readyState === 1) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        account = await PaymentAccount.findById(id);
      }
    } else {
      account = findDevPaymentAccountById(id);
    }

    if (!account) {
      return res.status(404).json({ error: "not_found", message: "Payment account not found." });
    }

    if (String(account.userId) !== userId) {
      return res.status(403).json({ error: "forbidden", message: "You are not authorized to modify this payment account." });
    }

    if (mongoose.connection.readyState === 1) {
      await PaymentAccount.updateMany({ userId }, { $set: { isPrimary: false } });
      account.isPrimary = true;
      await account.save();
    } else {
      for (const a of findDevPaymentAccountsByUser(userId)) {
        a.isPrimary = a.id === id;
      }
    }

    return res.json({
      success: true,
      message: "Primary payment method updated successfully.",
      account: account.toJSON ? account.toJSON() : account,
    });
  } catch (err) {
    console.error("Set primary payment account error:", err.message);
    return res.status(500).json({ error: "server_error", message: "Could not update primary payment method." });
  }
});

export default router;
