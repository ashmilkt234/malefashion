const User = require("../../models/userSchema");
const WalletTransaction = require("../../models/walletSchema");
const Order = require("../../models/orderSchema");

// ─── Helper: credit wallet and log transaction ───────────────────────────────
const creditWallet = async (userId, amount, description, orderId = null, orderID = "") => {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  user.wallet = (user.wallet || 0) + amount;
  await user.save();
  await WalletTransaction.create({
    userId,
    type: "credit",
    amount,
    description,
    orderId: orderId || null,
    orderID: orderID || "",
    balanceAfter: user.wallet,
    status: "completed",
  });
  return user.wallet;
};

// ─── Helper: debit wallet and log transaction ────────────────────────────────
const debitWallet = async (userId, amount, description, orderId = null, orderID = "") => {
  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");
  if ((user.wallet || 0) < amount) throw new Error("Insufficient wallet balance");
  user.wallet = user.wallet - amount;
  await user.save();
  await WalletTransaction.create({
    userId,
    type: "debit",
    amount,
    description,
    orderId: orderId || null,
    orderID: orderID || "",
    balanceAfter: user.wallet,
    status: "completed",
  });
  return user.wallet;
};

// ─── GET /wallet — wallet dashboard page ────────────────────────────────────
const getWallet = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.redirect("/login");

    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;
    const filter = req.query.filter || "all"; // all | credit | debit

    const user = await User.findById(userId).lean();
    if (!user) return res.redirect("/login");

    let query = { userId };
    if (filter === "credit") query.type = "credit";
    if (filter === "debit") query.type = "debit";

    const totalTx = await WalletTransaction.countDocuments(query);
    const transactions = await WalletTransaction.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const totalPages = Math.ceil(totalTx / limit);

    res.render("user/wallet", {
      title: "My Wallet",
      user,
      walletBalance: user.wallet || 0,
      transactions,
      currentPage: page,
      totalPages,
      filter,
    });
  } catch (error) {
    console.error("Wallet page error:", error);
    res.redirect("/userprofile");
  }
};

// ─── GET /wallet/balance — AJAX wallet balance ───────────────────────────────
const getWalletBalance = async (req, res) => {
  try {
    const userId = req.session.user;
    if (!userId) return res.status(500).json({ success: false, message: "Please login" });
    const user = await User.findById(userId).lean();
    res.status(500).json({ success: true, balance: user?.wallet || 0 });
  } catch (error) {
    console.error("Wallet balance error:", error);
    res.status(500).json({ success: false, message: "Could not fetch balance" });
  }
};

module.exports = { getWallet, getWalletBalance, creditWallet, debitWallet };
