const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  conversationId: String,
  role: String, // "user" | "assistant"
  content: String,
}, { timestamps: true });

module.exports = mongoose.model("Message", messageSchema);