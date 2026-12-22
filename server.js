
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

const rooms = new Map();

io.on("connection", socket => {

  socket.on("join-room", ({ roomCode }) => {
    const code = String(roomCode || "").trim().toUpperCase();

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      socket.emit("room-error", "Invalid room code.");
      return;
    }

    const members = rooms.get(code) || new Set();

    if (members.size >= 2) {
      socket.emit("room-error", "Room is full.");
      return;
    }

    members.add(socket.id);
    rooms.set(code, members);
    socket.join(code);
    socket.data.roomCode = code;

    socket.emit("room-joined", {
      isInitiator: members.size === 1
    });

    socket.to(code).emit("peer-joined");
  });

  ["offer", "answer", "ice-candidate"].forEach(event => {
    socket.on(event, data => {
      const code = socket.data.roomCode;
      if (code) socket.to(code).emit(event, data);
    });
  });

  socket.on("leave-room", () => {
    leaveRoom(socket);
  });

  socket.on("disconnect", () => {
    leaveRoom(socket);
  });
});

function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;

  const members = rooms.get(code);

  if (members) {
    members.delete(socket.id);
    if (members.size === 0) rooms.delete(code);
  }

  socket.to(code).emit("peer-left");
  socket.leave(code);
  delete socket.data.roomCode;
}

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log("Zafir Connect running on port " + PORT);
});
