  // userController.js
  const User = require("../../models/userSchema.js");
  const Category = require('../../models/categorySchema')
  const Product = require("../../models/productSchema")
  const Otp = require("../../models/otpSchema");
  const env = require("dotenv").config();
  const nodemailer = require("nodemailer");
  const bcrypt = require("bcrypt");

  // //  Generate OTP
  function generateOtp() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  //  Send OTP Email
  async function sendVerificationEmail(email, otp) {
    try {
      console.log("OTP", otp);
      const emailUser = process.env.NODEMAILER_EMAIL ? process.env.NODEMAILER_EMAIL.trim() : "";
      const emailPass = process.env.NODEMAILER_PASSWORD ? process.env.NODEMAILER_PASSWORD.trim().replace(/\s+/g, "") : "";
console.log("Email loaded:", !!emailUser);
console.log("Password loaded:", !!emailPass);
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: emailUser,
          pass: emailPass,
        },
      });
const isConnected = await transporter.verify();

console.log("Gmail SMTP Connected:", isConnected);
      const info = await transporter.sendMail({
        from: emailUser,
        to: email,
        subject: "Verify your account",
        text: `Your OTP is ${otp}`,
        html: `<b>Your OTP: ${otp}</b>`,
      });

      return Boolean(info && info.accepted && info.accepted.length > 0);
    } catch (error) {
      console.error("Error sending email", error);
      return false;
    }
  }



  // //  Verify OTP
  const verifyotp = async (req, res) => {
    try {
      const { otp } = req.body;

      if (!req.session.userData || !req.session.userData.email) {
        return res.status(401).json({ success: false, message: "Session expired. Please sign up again." });
      }

      const { email } = req.session.userData;

      if (!otp || String(otp).trim().length !== 6) {
        return res.status(400).json({ success: false, message: "Please enter a valid 6-digit OTP" });
      }

      const otpRecord = await Otp.findOne({ email, purpose: "signup" });

      if (!otpRecord) {
        return res.status(404).json({ success: false, message: "OTP not found or expired. Please resend." });
      }

      if (Date.now() > new Date(otpRecord.expiresAt).getTime()) {
        await Otp.deleteOne({ _id: otpRecord._id });
        return res.status(400).json({ success: false, message: "OTP expired. Please resend OTP." });
      }

      const isValid = await bcrypt.compare(String(otp).trim(), otpRecord.otp);
      if (!isValid) {
        return res.status(400).json({ success: false, message: "Invalid OTP. Please try again." });
      }

      // OTP SUCCESS
      await Otp.deleteOne({ _id: otpRecord._id });

      const { name, phone, password } = req.session.userData;

      const hashedPassword = await bcrypt.hash(password, 10);

      const user = new User({
        name,
        email,
        phone,
        password: hashedPassword
      });

      await user.save();

      req.session.user = user._id;
      req.session.userData = null;
      req.session.authType = null;

      req.session.save((err) => {
        if (err) {
          console.error("Session save error after registration:", err);
          return res.status(500).json({ success: false, message: "Session error. Please log in." });
        }
        return res.status(500).json({ success: true, message: "Registration successful!", redirectTo: "/" });
      });

    } catch (error) {
      console.error("verifyotp error:", error);
      return res.status(500).json({ success: false, message: "Server error" });
    }
  };




  // Resend OTP
  // Resend OTP
  const resendOtp = async (req, res) => {
    try {
      console.log("Resend OTP API hit");
      const email = req.session.userData?.email;
      const purpose = req.session.authType || "signup";

      if (!email) {
        return res.status(401).json({ success: false, message: "Session expired. Please try again." });
      }

      const otp = generateOtp();
      const hashedOtp = await bcrypt.hash(otp, 8);

      await Otp.deleteMany({ email, purpose });

      await Otp.create({
        email,
        otp: hashedOtp,
        purpose,
        expiresAt: new Date(Date.now() + 2 * 60 * 1000)
      });

      // Send email in the background so the response returns immediately
      sendVerificationEmail(email, otp)
        .then((sent) => {
          if (!sent) console.error("Failed to send OTP email to:", email);
        })
        .catch((err) => console.error("OTP email error:", err));

      console.log("OTP email sent successfully");
      return res.status(200).json({ success: true, message: "OTP resent successfully" });
    } catch (error) {
      console.error("resendOtp error:", error);
      return res.status(500).json({ success: false, message: "Server error while resending OTP" });
    }
  };

  const loadOtpPage = (req, res) => {
    try {
      const email = req.session.userData?.email;
      if (!email) {
        return res.redirect("/signup");
      }
      res.render("user/verify-otp", { email, message: "" });
    } catch (error) {
      console.log(error.message);
      res.status(500).send("Internal Server Error");
    }
  };

  //404
  const pageNotFound = async (req, res) => {
    try {
      res.render("user/page_404");
    } catch (error) {
      res.redirect("/pageNotFound");
    }
  };


  const loadHomepage = async (req, res) => {
    try {

      const categories = await Category.find({ isListed: true, isDeleted: false }).lean();


      const productData = await Product.find({
        isBlocked: false,
        isDeleted: { $ne: true },
        category: { $in: categories.map(c => c._id) },
        quantity: { $gt: 0 },
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();


      const userId = req.session.user || null;


      if (userId) {
        const userData = await User.findById(userId).lean();
        if (!userData) {
          return res.render("user/error", { message: "User not found" });
        }

        return res.render("user/home", {
          user: userData,
          products: productData,
          categories
        });
      }

      return res.render("user/home", {
        products: productData,
        categories,
      });
    } catch (error) {
      console.error("Homepage load error:", error);
      return res.render("user/error", { message: "Server error" });
    }
  };






  //  Shopping
  const loadShopping = async (req, res) => {
    try {
      const { category, sort, page = 1, minPrice, maxPrice, search } = req.query;

      const limit = 5;
      const currentPage = Number(page) || 1
      const skip = (currentPage - 1) * limit;

      let searchQuery = search
      if (Array.isArray(search)) {
        searchQuery = search.find(s => s?.trim() !== "") || "";
      }
      // Fetch ONLY listed categories
      const categories = await Category.find({ isListed: true, isDeleted: false }).lean();
      const categoryIds = categories.map(c => c._id.toString());

      let filter = {
        isBlocked: false,
        isDeleted: false,
        quantity: { $gt: 0 },
        category: { $in: categoryIds }
      };

      //  Price filter
      if (minPrice || maxPrice) {
        filter.salesPrice = {};
        if (minPrice) filter.salesPrice.$gte = Number(minPrice);
        if (maxPrice) filter.salesPrice.$lte = Number(maxPrice);
      }







      if (category) {
        if (!categoryIds.includes(category)) {
          return res.redirect("/shop");
        }
        filter.category = category;
      }


      if (searchQuery) {
        filter.productName = { $regex: searchQuery, $options: "i" };
      }
      let sortOption = { createdAt: -1 };
      if (sort === "lowtohigh") sortOption = { salesPrice: 1 };
      if (sort === "hightolow") sortOption = { salesPrice: -1 };

      const totalProducts = await Product.countDocuments(filter)
      // Fetch products
      const products = await Product.find(filter)
        .populate("category")
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .lean();
      const totalPages = Math.ceil(totalProducts / limit) || 1
      // Render
      res.render("user/shop", {
        products,
        categories,
        selectedCategory: category || null,
        sort: sort || "",
        currentPage,
        totalPages,
        minPrice: minPrice || "",
        maxPrice: maxPrice || "",
        search: search || "",
        title: "Shop - Men's Fashion",
        breadcrumb: [
          { name: "Home", url: "/" },
          { name: "Shop", url: "/shop" },
          category
            ? { name: categories.find(c => c._id.toString() === category)?.name, url: "#" }
            : null
        ].filter(Boolean)
      });

    } catch (error) {
      console.error("Shopping page error:", error);
      res.status(500).render("user/shop", {
        products: [],
        categories: [],
        title: "Shop - Men's Fashion",
        error: "Unable to load products at this time."
      });
    }
  };




  //  Signup
  const loadSignup = async (req, res) => {
    try {
      return res.render("user/signup", {
        blocked: req.query.blocked
      });
    } catch (error) {
      console.log("Signup page error", error);
      res.status(500).send("Server Error");
    }
  };

  //  Signup
  const signup = async (req, res) => {
    try {
      const { name, email, phone, password, confirmPassword } = req.body;

      if (password !== confirmPassword) {
        return res.render("user/signup", { message: "Passwords do not match" });
      }

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return res.render("user/signup", { message: "Email already exists" });
      }

      const otp = generateOtp();
      console.log("OTP:", otp);
      const hashedOtp = await bcrypt.hash(otp, 10);

      // delete old OTPs
      await Otp.deleteMany({ email, purpose: "signup" });

      await Otp.create({
        email,
        otp: hashedOtp,
        purpose: "signup",
        expiresAt: new Date(Date.now() + 2 * 60 * 1000)
      });

      const emailSent = await sendVerificationEmail(email, otp);
      if (!emailSent) {
        return res.render("user/signup", {
          message: "Failed to send verification OTP email. Please check your email credentials or try again."
        });
      }

      req.session.userData = { name, email, phone, password };
      req.session.authType = "signup";
      console.log("SESSION:", req.session.userData);
      req.session.save((err) => {
        if (err) {
          console.error("Session save error during signup:", err);
          return res.render("user/signup", { message: "Session error. Please try again." });
        }
        return res.redirect("/verify-otp");
      });
    } catch (error) {
      console.error("Signup error:", error);
      return res.render("user/signup", { message: "Something went wrong. Please try again." });
    }
  };
  /////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
  // Login
  const loadLogin = async (req, res) => {
    try {
      if (!req.session.user) {
        const success = req.session.success;
        const error = req.session.error;
        req.session.success = null;
        req.session.error = null;

        return res.render("user/login", { success, error });
      } else {
        return res.redirect("/");
      }
    } catch (error) {
      res.redirect("/pageNotFound");
    }
  };

  //  Login
  const login = async (req, res) => {
    try {
      const { email, password } = req.body;
      const findUser = await User.findOne({ isAdmin: false, email });

      if (!findUser) {
        return res.status(404).json({ success: false, message: "User not found" })
      }

      if (findUser.isBlocked) {
        return res.status(400).json({ success: false, message: "User blocked by admin" })
      }
      if (!findUser.password) {
        return res.status(400).json({
          message: "This account uses Google login. Please sign in with Google.",
        });
      }


      const passwordMatch = await bcrypt.compare(password, findUser.password);


      if (!passwordMatch) {
        return res.status(400).json({ success: false, message: "Incorrect password" });
      }

      req.session.user = findUser._id;
      req.session.isAdmin = false;
      res.status(500).json({ success: true, message: "Login successful" });

    } catch (error) {
      console.error("Login error:", error);
      return res.status(500).json({ success: false, message: "Login failed. Please try again." });
    }
  };

  //  Logout
  const logout = async (req, res) => {
    try {
      req.session.destroy(err => {
        if (err) {
          console.log("Session destruction error", err);
          return res.redirect("/pageNotFound");
        }
        res.clearCookie("user.sid");
        return res.redirect("/login");
      });
    } catch (error) {
      console.log("Logout error:", error);
      res.redirect("/pageNotFound");
    }
  };
  ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
  //  Forgot Password
  const loadForgotPassword = async (req, res) => {
    try {
      if (!req.session.user) {
        return res.render("user/forgot-password", { message: "" });
      } else {
        return res.redirect("/");
      }
    } catch (error) {
      console.error("Forgot password page error", error);
      res.redirect("/pageNotFound");
    }
  };
  //  Forgot Password
  const forgotPassword = async (req, res) => {
    try {
      const { email } = req.body;

      const user = await User.findOne({ email, isAdmin: false });
      if (!user) {
        return res.render("user/forgot-password", { message: "User not found with this email" });
      }

      const otp = generateOtp();
      console.log("Forgot Password OTP:", otp);
      const hashedOtp = await bcrypt.hash(otp, 10);

      await Otp.deleteMany({ email, purpose: "forgot-password" });

      await Otp.create({
        email,
        otp: hashedOtp,
        purpose: "forgot-password",
        expiresAt: new Date(Date.now() + 2 * 60 * 1000)
      });

      const emailSent = await sendVerificationEmail(email, otp);
      if (!emailSent) {
        return res.render("user/forgot-password", {
          message: "Failed to send OTP email. Please try again later."
        });
      }

      req.session.userData = { email };
      req.session.authType = "forgot-password";

      req.session.save((err) => {
        if (err) {
          console.error("Session save error on forgotPassword:", err);
          return res.render("user/forgot-password", { message: "Session error. Please try again." });
        }
        return res.render("user/ForgotOtp");
      });
    } catch (error) {
      console.error("forgotPassword error:", error);
      return res.render("user/forgot-password", { message: "Server error. Please try again." });
    }
  };




  // Reset Password
  const loadResetPassword = async (req, res) => {
    try {
      if (!req.session.isOtpVerified) {
        return res.render("user/newpassword");
      }
      return res.render("user/newpassword")
    } catch (error) {
      console.error("Reset password page error:", error);
      res.redirect("/pageNotFound");
    }
  };



  // -------------------- Verify OTP --------------------
  // -------------------- Verify OTP --------------------

  const verifyForgotOtp = async (req, res) => {
    try {
      const { otp } = req.body;
      if (!req.session.userData || !req.session.userData.email) {
        return res.status(401).json({ success: false, message: "Session expired. Please request a new OTP." });
      }
      const { email } = req.session.userData;

      const otpRecord = await Otp.findOne({ email, purpose: "forgot-password" });

      if (!otpRecord) {
        return res.status(404).json({ success: false, message: "OTP expired or not found. Please resend." });
      }

      if (Date.now() > new Date(otpRecord.expiresAt).getTime()) {
        await Otp.deleteOne({ _id: otpRecord._id });
        return res.status(400).json({ success: false, message: "OTP expired. Please resend OTP." });
      }

      const valid = await bcrypt.compare(String(otp).trim(), otpRecord.otp);
      if (!valid) {
        return res.status(400).json({ success: false, message: "Invalid OTP. Please try again." });
      }

      await Otp.deleteOne({ _id: otpRecord._id });

      req.session.isOtpVerified = true;
      req.session.save((err) => {
        if (err) {
          console.error("Session save error on verifyForgotOtp:", err);
          return res.status(500).json({ success: false, message: "Session error" });
        }
        return res.status(500).json({ success: true, redirect: "/reset-password" });
      });
    } catch (error) {
      console.error("verifyForgotOtp error:", error);
      return res.status(500).json({ success: false, message: "Server error" });
    }
  };

  //  Reset Password

  const resetPassword = async (req, res) => {
    try {
      // OTP must be verified first
      if (!req.session.isOtpVerified) {
        return res.status(400).json({
          success: false,
          message: "OTP verification required"
        });
      }

      // Session check
      if (!req.session.userData || !req.session.userData.email) {
        return res.status(401).json({
          success: false,
          message: "Session expired"
        });
      }

      const { password, confirmPassword } = req.body;
      const { email } = req.session.userData;

      if (password !== confirmPassword) {
        return res.status(400).json({
          success: false,
          message: "Passwords do not match"
        });
      }

      const findUser = await User.findOne({ email, isAdmin: false });
      if (!findUser) {
        return res.status(404).json({
          success: false,
          message: "User not found"
        });
      }

      // Update password
      findUser.password = await bcrypt.hash(password, 10);
      await findUser.save();

      console.log("Password updated successfully for:", email);


      req.session.destroy(err => {
        if (err) {
          console.error("Session destroy error:", err);
          return res.status(400).json({
            success: false,
            message: "Session cleanup failed"
          });
        }

        return res.status(200).json({
          success: true,
          message: "Password reset successfully",
          redirect: "/login"
        });
      });

    } catch (error) {
      console.error("Reset password error:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error"
      });
    }
  };


  //  Error
  const loadErrorPage = (req, res) => {
    res.render("user/error");
  };


  module.exports = {
    loadHomepage,
    pageNotFound,
    loadShopping,
    loadSignup,
    signup,
    verifyotp,
    resendOtp,
    loadLogin,
    login,
    logout,
    loadForgotPassword,
    forgotPassword,
    loadResetPassword,
    loadErrorPage,
    loadOtpPage,
    verifyForgotOtp,
    resetPassword,

  };