const express = require('express');
const { model } = require('mongoose');
const path = require("path")
const env = require("dotenv").config()
const session = require("express-session")
const flash = require('connect-flash');
const passport = require("./config/passport.js")
const db = require("./config/db.js")
const nocache = require("nocache");
const attachUser = require("./middleware/attachUser.js");
const errorMiddleware = require("./middleware/errorMiddleware");
const wishlistCountMiddleware = require("./middleware/wishlistCount");
const app = express()

const adminRouter = require("./routes/adminRouter.js")
const userRouter = require("./routes/userRouter.js")

const cartCountMiddleware = require("./middleware/cartCount.js")
const blockCheck = require("./middleware/blockMiddleware")
//connect to database
db()
//Middleware
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
const adminSession = session({
  name: "admin.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 72 * 60 * 60 * 1000
  }
});

const userSession = session({
  name: "user.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 72 * 60 * 60 * 1000
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith("/admin") || req.path.startsWith("/category")) {
    return adminSession(req, res, next);
  }
  return userSession(req, res, next);
});
app.use(flash())

app.use((req, res, next) => {
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  next();
});



// app.use(userMiddleware)
// app.use(locals)
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});
app.use(nocache())
app.use(passport.initialize())
app.use(passport.session())
app.use(blockCheck);
app.use(attachUser)
app.use(cartCountMiddleware)
app.use(wishlistCountMiddleware)

app.use("/uploads", express.static(path.join(__dirname, "public/uploads")));

app.use(express.static(path.join(__dirname, "public")));







//set View engine and view folder
app.set("view engine", "ejs");
app.set("views", [
  path.join(__dirname, "views"),
]);



//Routes
app.use("/admin", adminRouter)
app.use("/", userRouter);
app.use("/category", adminRouter)
app.use("/profile", userRouter);
app.use(errorMiddleware)

app.listen(process.env.PORT, () => {
  console.log(`Server Running on http://localhost:${process.env.PORT}`);
})


module.exports = app;