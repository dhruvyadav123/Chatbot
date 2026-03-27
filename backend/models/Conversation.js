const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema({
  userId: String,
}, { timestamps: true });

module.exports = mongoose.model("Conversation", conversationSchema);