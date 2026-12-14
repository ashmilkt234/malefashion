const express = require("express");
const router = express.Router();
const userController = require("../controllers/user/userController");
const productControlleruser = require("../controllers/user/productControlleruser");
const userProfile= require('../controllers/user/userProfile.js');
const addressController=require("../controllers/user/addressController.js");
const authController=require("../controllers/user/authController.js");
const cartController=require("../controllers/user/cartController.js");
const wishlistController=require("../controllers/user/wishlistController.js");
const checkoutController=require("../controllers/user/checkoutController.js");
const orderController=require("../controllers/user/orderController.js");
const walletController=require("../controllers/user/walletController.js");
const passport = require("passport");
const multerProfile=require("../middleware/multerProfile.js");

const guestAuth=require("../middleware/guestUserAuth.js");
const userAuth = require("../middleware/userAuth.js");
const blockCheck = require("../middleware/blockMiddleware.js");
const Address = require("../models/addressSchema.js");




router.get("/",userController.loadHomepage);
router.get("/pageNotFound", userController.pageNotFound);
router.get("/error", userController.loadErrorPage);



// Signup / OTP flow
router.get("/signup",guestAuth,userController.loadSignup);
router.post("/signup", userController.signup);
router.get("/verify-otp", userController.loadOtpPage);  
router.post("/verify-otp", userController.verifyotp);   
router.post("/resend-otp", userController.resendOtp)







// Google Auth
router.get("/auth/google", authController.googleLogin);
router.get(
  "/auth/google/callback",authController.googleCallback);




// Shop
router.get("/Shop", userController.loadShopping);


// Login / Logout
router.get("/login",guestAuth,userController.loadLogin);
router.post("/login", userController.login);
router.get("/logout",userAuth, userController.logout);




// Forgot / Reset Password
router.get("/forgot-password",guestAuth, userController.loadForgotPassword);
router.post("/forgot-password", userController.forgotPassword);
router.get("/reset-password", userController.loadResetPassword);
router.post("/reset-password", userController.resetPassword);
router.post("/verify-forgot-otp", userController.verifyForgotOtp);
router.post("/auth/reset-password", userController.resetPassword);
// //product mangement
router.get("/productDetails/:id",productControlleruser.getProductDetailPage);


//userprofile


router.get("/userProfile",userProfile.getUserProfile);
router.get("/userprofile", userProfile.getUserProfile)
router.get("/changepassword",userProfile.getchangepassword)
router.post("/changepassword",userProfile.postchangepassword)
router.post("/update",userProfile.updateProfile);
router.put("/update",userProfile.updateProfile);
router.post("/profile/update", userProfile.updateProfile)
router.put("/profile/update", userProfile.updateProfile)
router.post("/verify-email-otp",userProfile.verifyEmailOtp);
router.post("/profile/verify-email-otp", userProfile.verifyEmailOtp);
router.post("/resend-email-otp", userProfile.resendEmailOtp);
router.get("/editProfile",userProfile.loadEditProfile)
router.get("/change-email",userProfile.getEmailChange)
router.post("/change-email",userProfile.postEmailChange);
// router.post("/update-email",userProfile.)
// router.post("/save-new-email",userProfile.saveNewEmail)
// router.post("/profile/update-email",userProfile.updateEmail)

//Address
router.get("/address", addressController.loadAddress);
router.post("/address/add", addressController.addAddress);
router.get("/address/edit/:id", addressController.editAddressPage);
router.post("/address/edit/:id", addressController.updateAddress);
router.put("/address/edit/:id", addressController.updateAddress);
router.delete("/address/:id/delete", addressController.deleteAddress);
router.post("/address/:id/delete", addressController.deleteAddress);
router.patch("/address/:id/default", addressController.setDefaultAddress);
router.post("/address/:id/default", addressController.setDefaultAddress);


//Cart
router.get("/cart",cartController.loadCart);
router.post("/cart/add",cartController.addToCart);
router.delete("/cart/remove",cartController.removeFromCart);
router.post("/cart/remove",cartController.removeFromCart);
router.patch("/cart/update",cartController.updateCartQuantity);
router.post("/cart/update",cartController.updateCartQuantity);
router.put("/cart/update",cartController.updateCartQuantity);



//wishlist
router.get("/wishlist",wishlistController.loadWishlist);
router.post("/add-to-wishlist",wishlistController.addToWishlist);
router.delete("/remove-from-wishlist",wishlistController.removeFromWishlist);
router.post("/remove-from-wishlist",wishlistController.removeFromWishlist);
router.get("/wishlist/status",wishlistController.getWishlistStatus);
router.post("/move-to-cart",wishlistController.moveToCart);

//checkout
router.get("/checkout",checkoutController.loadCheckout);
router.get("/payment",checkoutController.getPaymentPage);
router.get("/payment-failed", checkoutController.getPaymentFailedPage);
router.post("/apply-coupon", userAuth, checkoutController.applyCoupon);
router.delete("/remove-coupon", userAuth, checkoutController.removeCoupon);
router.post("/remove-coupon", userAuth, checkoutController.removeCoupon);
router.get("/available-coupons", userAuth, checkoutController.getAvailableCoupons);
router.post("/checkout/apply-coupon", userAuth, checkoutController.applyCoupon);
router.delete("/checkout/remove-coupon", userAuth, checkoutController.removeCoupon);
router.post("/checkout/remove-coupon", userAuth, checkoutController.removeCoupon);
router.post("/place-order",checkoutController.placeOrder);
router.post('/checkout/proceed', checkoutController.proceedToPayment);
router.post('/checkout/add-address', checkoutController.addAddressFromCheckout);
router.post("/razorpay/create-order", checkoutController.createRazorpayOrder);
router.post("/razorpay/verify-payment", checkoutController.verifyRazorpayPayment);

router.get('/payment-failed',checkoutController.paymentFailed )

// coupon fallback
router.get(["/coupons", "/coupon"], (req, res) => res.redirect("/admin/coupons"));

//order
router.get("/order",orderController.listOrder);
router.get("/order/:id",orderController.orderDetail);
router.patch("/order/:id/cancel",orderController.cancelOrder);
router.post("/order/:id/cancel",orderController.cancelOrder);
router.patch("/order/:id/cancel-item",orderController.cancelItem);
router.post("/order/:id/cancel-item",orderController.cancelItem);
router.patch("/order/:id/return",orderController.returnOrder);
router.post("/order/:id/return",orderController.returnOrder);
router.patch("/order/:id/return-item",orderController.returnItem);
router.post("/order/:id/return-item",orderController.returnItem);
router.get("/order/:id/invoice",orderController.downloadInvoice);
router.get("/order-success",orderController.orderSuccess);


//change username
router.get("/profile/change-username",userProfile.getChangeUsername);
router.post("/profile/change-username",userProfile.postChangeUsername);
router.get("/profile/change-username-otp", userProfile.getChangeUsernameOtp);
router.post("/profile/verify-username-otp", userProfile.verifyUsernameOtp);
router.post("/profile/resend-username-otp", userProfile.resendUsernameOtp);
router.get('/profile/check-email', userProfile.checkEmailExist)
router.post("/profile/resend-email-otp",userProfile.resendEmailOtp)
router.post("/profile/upload",multerProfile.single("profilePicture"),userProfile.uploadProfilePicture);
router.delete('/profile/remove-photo', userProfile.removeProfilePhoto);
router.get('/profile/remove-photo', userProfile.removeProfilePhoto);

// ─── Wallet ───────────────────────────────────────────────────────────────────
router.get("/wallet", userAuth, walletController.getWallet);
router.get("/wallet/balance", userAuth, walletController.getWalletBalance);

module.exports = router;
