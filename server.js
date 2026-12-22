const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false } });app.use(express.static(__dirname));
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/index.html");
});

app.get("/app.js", (req, res) => {
  res.sendFile(__dirname + "/app.js");
});

app.get("/style.css", (req, res) => {
  res.sendFile(__dirname + "/style.css");
});

const rooms = new Map();

io.on("connection", socket => {
  socket.on("join-room", ({ roomCode }) => {
    const code = String(roomCode || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      socket.emit("room-error", "Room code must be 6 letters or numbers.");
      return;
    }

    const members = rooms.get(code) || new Set();
    if (members.size >= 2 || members.has(socket.id)) {
      socket.emit("room-error", "This room is full or you are already connected.");
      return;
    }

    members.add(socket.id);
    rooms.set(code, members);
    socket.join(code);
    socket.data.roomCode = code;
    socket.emit("room-joined", { isInitiator: members.size === 1 });
    socket.to(code).emit("peer-joined");
  });

  socket.on("offer", payload => {
    if (socket.data.roomCode) socket.to(socket.data.roomCode).emit("offer", payload);
  });
  socket.on("answer", payload => {
    if (socket.data.roomCode) socket.to(socket.data.roomCode).emit("answer", payload);
  });
  socket.on("ice-candidate", payload => {
    if (socket.data.roomCode) socket.to(socket.data.roomCode).emit("ice-candidate", payload);
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const members = rooms.get(code);
    if (members) {
      members.delete(socket.id);
      if (!members.size) rooms.delete(code);
    }
    socket.to(code).emit("peer-left");
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Zafir Connect running on port ${port}`));
