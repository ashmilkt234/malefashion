const User = require("../models/userSchema");

const guestAuth = async (req, res, next) => {
  try {
    if (req.session.user) {
      const user = await User.findById(req.session.user).lean();


      if (!user || user.isBlocked) {
        return req.session.destroy(() => {
          res.clearCookie("user.sid");
          if (user && user.isBlocked) {
            return res.status(403).render("user/blocked", {
              title: "Account Restricted"
            });
          }
          return res.redirect("/login");
        });
      }
      // Logged in & active user
      return res.redirect("/");
    }

    next();
  } catch (error) {
    console.log("Guest Auth Error:", error);
    req.session.destroy(() => {
      res.clearCookie("user.sid");
      res.redirect("/login");
    });
  }
};

module.exports = guestAuth;
