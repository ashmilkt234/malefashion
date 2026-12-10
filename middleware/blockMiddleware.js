const User = require("../models/userSchema");

const blockCheck = async (req, res, next) => {
  try {
    // Skip admin routes and static assets
    if (
      req.path.startsWith("/admin") ||
      req.path.startsWith("/category") ||
      req.path.startsWith("/uploads") ||
      /\.(css|js|png|jpg|jpeg|gif|svg|webp|ico|woff|woff2|ttf|eot|map)$/i.test(req.path)
    ) {
      return next();
    }

    // Allow guests
    if (!req.session.user) {
      return next();
    }

    const user = await User.findById(req.session.user).lean();

    // User removed from DB
    if (!user) {
      return req.session.destroy(() => {
        res.clearCookie("user.sid");
        res.redirect("/login");
      });
    }

    // User blocked by admin
    if (user.isBlocked && !user.isAdmin) {
      const isApiRequest =
        req.xhr ||
        (req.headers.accept && req.headers.accept.includes("application/json")) ||
        (req.headers["content-type"] && req.headers["content-type"].includes("application/json"));

      return req.session.destroy(() => {
        res.clearCookie("user.sid");
        if (isApiRequest) {
          return res.status(403).json({
            success: false,
            blocked: true,
            message: "Your account has been blocked by admin."
          });
        }
        res.status(403).render("user/blocked", {
          title: "Account Restricted"
        });
      });
    }

    //  user to request
    req.user = user;
    next();

  } catch (error) {
    console.error("Block Check Error:", error);
    next();
  }
};

module.exports = blockCheck;
