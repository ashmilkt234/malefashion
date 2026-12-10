const User = require("../models/userSchema");

const userAuth = async (req, res, next) => {
  if (!req.session.user) return res.redirect("/login");

  const user = await User.findById(req.session.user);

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

  next();
};
 
module.exports = userAuth;
