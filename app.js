
const socket = io();

const $ = id => document.getElementById(id);

let roomCode = "";
let localStream = null;
let pc = null;
let isInitiator = false;
let pendingCandidates = [];

const config = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ]
};

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, b => chars[b % chars.length]).join("");
}

function showHome(message = "") {
  $("welcome").classList.remove("hidden");
  $("call").classList.add("hidden");
  $("homeStatus").textContent = message;
}

function showCall() {
  $("welcome").classList.add("hidden");
  $("call").classList.remove("hidden");
  $("roomLabel").textContent = roomCode;
}

async function startRoom(code) {
  if (roomCode) return;

  code = String(code || "").trim().toUpperCase();

  if (!/^[A-Z0-9]{6}$/.test(code)) {
    $("homeStatus").textContent = "Enter a valid 6-character room code.";
    return;
  }

  $("homeStatus").textContent = "Requesting camera permission...";

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });
  } catch (error) {
    $("homeStatus").textContent =
      "Camera or microphone permission denied. Please allow access and try again.";
    return;
  }

  roomCode = code;
  $("localVideo").srcObject = localStream;
  $("localPlaceholder").classList.add("hidden");

  showCall();
  $("callStatus").textContent = "Joining room...";

  socket.emit("join-room", { roomCode });
}

function createPeer() {
  if (pc) return pc;

  pc = new RTCPeerConnection(config);

  localStream.getTracks().forEach(track => {
    pc.addTrack(track, localStream);
  });

  pc.ontrack = event => {
    $("remoteVideo").srcObject = event.streams[0];
    $("remotePlaceholder").classList.add("hidden");
    $("callStatus").textContent = "Video call connected!";
  };

  pc.onicecandidate = event => {
    if (event.candidate) {
      socket.emit("ice-candidate", event.candidate);
    }
  };

  pc.onconnectionstatechange = () => {
    if (!pc) return;

    const state = pc.connectionState;

    if (state === "connected") {
      $("callStatus").textContent = "Connected successfully!";
    } else if (state === "failed") {
      $("callStatus").textContent =
        "Connection failed. This network may require a TURN server.";
    } else if (state === "disconnected") {
      $("callStatus").textContent = "Connection interrupted...";
    }
  };

  return pc;
}

async function makeOffer() {
  try {
    const peer = createPeer();
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    socket.emit("offer", offer);
  } catch (error) {
    $("callStatus").textContent = "Could not start the call.";
    console.error(error);
  }
}

async function addPendingCandidates() {
  if (!pc || !pc.remoteDescription) return;

  for (const candidate of pendingCandidates) {
    await pc.addIceCandidate(candidate);
  }

  pendingCandidates = [];
}

socket.on("room-joined", async data => {
  isInitiator = data.isInitiator;

  $("callStatus").textContent = isInitiator
    ? "Room created. Waiting for someone to join..."
    : "Joined room. Connecting...";

  if (!isInitiator) createPeer();
});

socket.on("peer-joined", async () => {
  $("callStatus").textContent = "Other person joined. Connecting...";
  if (isInitiator) await makeOffer();
});

socket.on("offer", async offer => {
  try {
    const peer = createPeer();

    await peer.setRemoteDescription(offer);
    await addPendingCandidates();

    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);

    socket.emit("answer", answer);
  } catch (error) {
    console.error(error);
    $("callStatus").textContent = "Could not connect. Please try again.";
  }
});

socket.on("answer", async answer => {
  try {
    if (!pc) return;

    await pc.setRemoteDescription(answer);
    await addPendingCandidates();
  } catch (error) {
    console.error(error);
  }
});

socket.on("ice-candidate", async candidate => {
  try {
    const ice = new RTCIceCandidate(candidate);

    if (pc && pc.remoteDescription) {
      await pc.addIceCandidate(ice);
    } else {
      pendingCandidates.push(ice);
    }
  } catch (error) {
    console.error(error);
  }
});

socket.on("peer-left", () => {
  $("remoteVideo").srcObject = null;
  $("remotePlaceholder").classList.remove("hidden");
  $("callStatus").textContent = "The other person left.";
  if (pc) {
    pc.close();
    pc = null;
  }
  pendingCandidates = [];
});

socket.on("room-error", message => {
  cleanup();
  showHome(message);
});

socket.on("connect_error", () => {
  $("callStatus").textContent = "Server connection problem. Please retry.";
});

$("createBtn").addEventListener("click", () => {
  startRoom(makeCode());
});

$("joinBtn").addEventListener("click", () => {
  startRoom($("roomInput").value);
});

$("roomInput").addEventListener("input", event => {
  event.target.value = event.target.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
});

$("copyBtn").addEventListener("click", async () => {
  const link = location.origin + "/?room=" + roomCode;

  try {
    await navigator.clipboard.writeText(link);
    $("copyBtn").textContent = "Link Copied!";
  } catch {
    window.prompt("Copy this meeting link:", link);
  }

  setTimeout(() => {
    $("copyBtn").textContent = "Copy Meeting Link";
  }, 2000);
});

$("micBtn").addEventListener("click", () => {
  if (!localStream) return;

  const track = localStream.getAudioTracks()[0];
  if (!track) return;

  track.enabled = !track.enabled;
  $("micBtn").textContent = track.enabled ? "Mute" : "Unmute";
});

$("cameraBtn").addEventListener("click", () => {
  if (!localStream) return;

  const track = localStream.getVideoTracks()[0];
  if (!track) return;

  track.enabled = !track.enabled;
  $("cameraBtn").textContent =
    track.enabled ? "Camera off" : "Camera on";
});

function cleanup() {
  if (pc) {
    pc.close();
    pc = null;
  }

  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }

  $("localVideo").srcObject = null;
  $("remoteVideo").srcObject = null;

  $("localPlaceholder").classList.remove("hidden");
  $("remotePlaceholder").classList.remove("hidden");

  pendingCandidates = [];
  roomCode = "";
  isInitiator = false;
}

$("hangupBtn").addEventListener("click", () => {
  if (roomCode) socket.emit("leave-room");

  cleanup();
  showHome("Call ended.");
});

const params = new URLSearchParams(location.search);
const invitedRoom = params.get("room");

if (invitedRoom) {
  $("roomInput").value = invitedRoom.toUpperCase();
  startRoom(invitedRoom);
}
