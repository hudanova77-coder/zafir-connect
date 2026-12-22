ZAFIR CONNECT — SETUP

What this is:
A two-person video calling website. One person creates a six-character room code;
the other person enters that code. It uses WebRTC for audio/video and Socket.IO
for signaling.

RUN LOCALLY:
1. Install Node.js (LTS) on your computer.
2. Extract this ZIP.
3. Open a terminal in the extracted folder.
4. Run: npm install
5. Run: npm start
6. Open http://localhost:3000 in two browser tabs/devices.

IMPORTANT BEFORE PUBLIC INTERNET USE:
- Camera/microphone access requires HTTPS on public websites. Localhost is an exception.
- Deploy this Node app to a host that supports persistent WebSocket connections.
- Configure a TURN server (for example, a reputable managed TURN provider) in
  public/app.js under RTCPeerConnection iceServers. STUN alone will not connect
  every pair of networks.
- Use HTTPS, do not expose room codes publicly, and add authentication/rate limits
  if you make this a public service.
- This starter is designed for exactly two participants per room.
- The current server has in-memory room state; restarting the server clears rooms.

This is a starter project, not a hosted website. The ZIP does not create a public
internet address by itself.
