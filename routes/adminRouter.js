const express = require("express");
const router = express.Router();

const adminDashboardController=require("../controllers/admin/adminDashboardController")
const adminUserController=require("../controllers/admin/adminUserController")
const adminAuthController=require("../controllers/admin/adminAuthController")
const adminErrorController=require("../controllers/admin/adminErrorController")
const orderController=require("../controllers/admin/orderController")
// const userController=require("../controllers/admin/userController")
const categoryController=require("../controllers/admin/categoryController")
const productController=require("../controllers/admin/productController")
const adminAuth=require("../middleware/adminAuth")
const guestAdmin=require("../middleware/guestAdmin")
const inventoryController = require("../controllers/admin/inventoryController")
const nocache = require("nocache");
const uploads = require("../middleware/multerConfig"); 
const multer=require("multer")
const upload=multer()


// ----------------- Admin Authentication -----------------
router.get("/login",guestAdmin,nocache(),adminAuthController.loadLogin);
router.post("/login",guestAdmin,nocache(),adminAuthController.adminLogin);
router.get("/logout",adminAuth,adminAuthController.logout)



// Error page
router.get("/pageerror", adminErrorController.pageerror)



// ----------------- Dashboard -----------------
router.get("/dashboard",adminAuth, adminDashboardController.loadDashboard);


//  Users -----------------
router.get("/user", adminAuth, adminUserController.userInfo);
router.patch("/user/:id/block", adminAuth, adminUserController.userBlocked);
router.post("/user/:id/block", adminAuth, adminUserController.userBlocked);
router.patch("/user/:id/unblock", adminAuth, adminUserController.userunBlocked);
router.post("/user/:id/unblock", adminAuth, adminUserController.userunBlocked);

router.post("/logout", adminAuth, adminAuthController.logout);


// ----------------- Categories -----------------
router.get("/category", adminAuth, categoryController.categoryInfo); 
router.post("/addCategory", adminAuth, categoryController.addCategory);
router.post("/addCategoryOffer", adminAuth, categoryController.addCategoryOffer);
router.delete("/removeCategoryOffer", adminAuth, categoryController.removeCategoryOffer);
router.post("/removeCategoryOffer", adminAuth, categoryController.removeCategoryOffer);
router.get("/addCategory", adminAuth, categoryController.loadAddCategory)
router.get("/listCategory",adminAuth,categoryController.getListCategory)
router.get("/unlistCategory",adminAuth,categoryController.getUnlistCategory)
router.get(["/category/edit/:id", "/edit/:id"], adminAuth, categoryController.loadEditCategory);
router.post(["/category/edit/:id", "/edit/:id"], adminAuth, upload.none(), categoryController.editCategory);
router.put(["/category/edit/:id", "/edit/:id"], adminAuth, upload.none(), categoryController.editCategory);
router.delete("/category/delete/:id",adminAuth,categoryController.softDeletecategory)
router.post("/category/delete/:id",adminAuth,categoryController.softDeletecategory)
router.patch("/category/restore/:id",adminAuth,categoryController.restorecategory)
router.post("/category/restore/:id",adminAuth,categoryController.restorecategory)
// ----------------- Products -----------------

router.get("/addProduct",adminAuth,productController.getProductAddPage)
// router.get("/product/:id",adminAuth,productController.getProduct)
router.post("/addProduct",adminAuth,uploads.array("productImage",3),productController.addProducts)
router.get("/product",adminAuth,productController.getAllProducts)

router.patch("/product/:id/block",adminAuth,productController.blockProduct)//
router.patch('/product/:id/updatestock',adminAuth,productController.updatestock)
router.patch("/product/:id/unblock",adminAuth,productController.unblockProduct)

router.get("/editProduct/:id",adminAuth,productController.getEditProduct)

router.post("/editProduct/:id",adminAuth,uploads.array("productImage",3),productController.editProduct)//
router.put("/editProduct/:id",adminAuth,uploads.array("productImage",3),productController.editProduct)

router.delete("/deleteImage",adminAuth,productController.deleteSingleImage)


router.delete("/product/:id/soft-delete",adminAuth,productController.softDelete)
router.post("/product/:id/soft-delete",adminAuth,productController.softDelete)

router.patch("/product/:id/restore",adminAuth,productController.restore)
router.post("/product/:id/restore",adminAuth,productController.restore)

router.post("/addProductOffer", adminAuth, productController.addProductOffer);
router.delete("/removeProductOffer", adminAuth, productController.removeProductOffer);
router.post("/removeProductOffer", adminAuth, productController.removeProductOffer);

router.get("/orders", orderController.loadOrders)
router.get("/orders/edit/:id",orderController.editOrderPage)
router.post("/orders/edit/:id",orderController.updateOrder)
router.put("/orders/edit/:id",orderController.updateOrder)
router.patch("/orders/cancel/:id",orderController.cancelOrder)
router.get("/orders/cancel/:id",orderController.cancelOrder)
router.patch("/orders/approve-return/:id", orderController.approveReturn)
router.post("/orders/approve-return/:id", orderController.approveReturn)
router.patch("/orders/reject-return/:id", orderController.rejectReturn)
router.post("/orders/reject-return/:id", orderController.rejectReturn)
router.patch("/orders/:orderId/approve-item-return/:itemId", orderController.approveItemReturn)
router.post("/orders/:orderId/approve-item-return/:itemId", orderController.approveItemReturn)
router.patch("/orders/:orderId/reject-item-return/:itemId", orderController.rejectItemReturn)
router.post("/orders/:orderId/reject-item-return/:itemId", orderController.rejectItemReturn)
router.patch("/orders/:orderId/cancel-item/:itemId", orderController.cancelItem)
router.post("/orders/:orderId/cancel-item/:itemId", orderController.cancelItem)

router.get("/inventory", inventoryController.loadInventory)
router.patch("/inventory/adjust", inventoryController.adjustStock)
router.post("/inventory/adjust", inventoryController.adjustStock)
router.patch("/orders/mark-returned/:id", orderController.markReturned);
router.get("/orders/mark-returned/:id", orderController.markReturned);

// ----------------- Coupons -----------------
const couponController = require("../controllers/admin/couponController");
router.get(["/coupons", "/coupon"], adminAuth, couponController.loadCoupons);
router.get(["/coupons/add", "/coupon/add"], adminAuth, couponController.loadAddCoupon);
router.post(["/coupons/add", "/coupon/add"], adminAuth, couponController.addCoupon);
router.get(["/coupons/edit/:id", "/coupon/edit/:id"], adminAuth, couponController.loadEditCoupon);
router.post(["/coupons/edit/:id", "/coupon/edit/:id"], adminAuth, couponController.editCoupon);
router.put(["/coupons/edit/:id", "/coupon/edit/:id"], adminAuth, couponController.editCoupon);
router.patch(["/coupons/toggle/:id", "/coupon/toggle/:id"], adminAuth, couponController.toggleCoupon);
router.post(["/coupons/toggle/:id", "/coupon/toggle/:id"], adminAuth, couponController.toggleCoupon);
router.delete(["/coupons/delete/:id", "/coupon/delete/:id"], adminAuth, couponController.deleteCoupon);
router.post(["/coupons/delete/:id", "/coupon/delete/:id"], adminAuth, couponController.deleteCoupon);

// ----------------- Sales Report -----------------
const salesReportController = require("../controllers/admin/salesReportController");
router.get("/salesReport", adminAuth, salesReportController.getSalesReportPage);
router.get("/salesReport/download/excel", adminAuth, salesReportController.downloadExcelReport);
router.get("/salesReport/download/pdf", adminAuth, salesReportController.downloadPdfReport);

module.exports = router;    