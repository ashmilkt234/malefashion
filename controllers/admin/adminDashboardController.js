const User = require("../../models/userSchema");
const Order = require("../../models/orderSchema");
const Product = require("../../models/productSchema");
const Category = require("../../models/categorySchema");

const loadDashboard = async (req, res) => {
  try {
    if (!req.session.adminId || !req.session.isAdmin) {
      return res.redirect("/admin/login");
    }

    // 1. Total Users
    const totalUsers = await User.countDocuments({ isAdmin: false });

    // 2. Orders Statistics
    const totalOrders = await Order.countDocuments();
    const pendingOrders = await Order.countDocuments({ 
      status: { $in: ["Pending", "Shipped", "Out for Delivery"] } 
    });
    const deliveredOrders = await Order.countDocuments({ status: "Delivered" });
    const cancelledOrders = await Order.countDocuments({ status: "Cancelled" });

    // 3. Total Sales (revenue from non-cancelled orders)
    const salesAgg = await Order.aggregate([
      { $match: { status: { $ne: "Cancelled" } } },
      {
        $group: {
          _id: null,
          totalSales: { $sum: "$totalAmount" },
          totalDiscounts: { $sum: "$couponDiscount" }
        }
      }
    ]);
    const totalSales = salesAgg.length > 0 ? (salesAgg[0].totalSales || 0) : 0;
    const totalDiscounts = salesAgg.length > 0 ? (salesAgg[0].totalDiscounts || 0) : 0;

    // 4. Monthly Sales Data for Chart (last 6-12 months of current year)
    const currentYear = new Date().getFullYear();
    const monthlySalesAgg = await Order.aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date(currentYear, 0, 1),
            $lte: new Date(currentYear, 11, 31, 23, 59, 59)
          },
          status: { $ne: "Cancelled" }
        }
      },
      {
        $group: {
          _id: { $month: "$createdAt" },
          monthlySales: { $sum: "$totalAmount" },
          count: { $sum: 1 }
        }
      },
      { $sort: { "_id": 1 } }
    ]);

    const months = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun", 
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
    ];

    const monthlySales = Array(12).fill(0);
    monthlySalesAgg.forEach(item => {
      // month index is 1-based in mongodb
      monthlySales[item._id - 1] = item.monthlySales;
    });

    // 5. Recent Orders (Top 5)
    const recentOrders = await Order.find()
      .populate("userId", "name email")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    // 6. Top 5 Best Selling Products
    const topProductsAgg = await Order.aggregate([
      { $match: { status: { $ne: "Cancelled" } } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.productId",
          totalQuantity: { $sum: "$items.quantity" },
          totalRevenue: { $sum: { $multiply: ["$items.quantity", "$items.price"] } }
        }
      },
      { $sort: { totalQuantity: -1 } },
      { $limit: 5 }
    ]);

    const topProductIds = topProductsAgg.map(p => p._id);
    const productDocs = await Product.find({ _id: { $in: topProductIds } }).lean();

    const topProducts = topProductsAgg.map(item => {
      const prod = productDocs.find(p => p._id.toString() === item._id?.toString());
      return {
        productName: prod ? prod.productName : "Unknown Product",
        category: prod ? prod.category : null,
        image: prod && prod.productImage && prod.productImage.length > 0 ? prod.productImage[0] : null,
        salesPrice: prod ? prod.salesPrice : 0,
        totalQuantity: item.totalQuantity,
        totalRevenue: item.totalRevenue
      };
    });

    res.render("admin/dashboard", {
      totalUsers,
      totalOrders,
      totalSales,
      pendingOrders,
      deliveredOrders,
      cancelledOrders,
      totalDiscounts,
      months,
      monthlySales,
      recentOrders,
      topProducts
    });

  } catch (error) {
    console.log("Dashboard error:", error);
    res.redirect("/admin/error?message=Dashboard error");
  }
};

module.exports = { loadDashboard };
