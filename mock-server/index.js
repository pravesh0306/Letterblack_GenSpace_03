const express = require('express');
const app = express();
const port = 3001; // Or any other port not used by the main app

app.use(express.json());

// Middleware to simulate network delay
app.use((req, res, next) => {
  const delay = Math.random() * 2000 + 500; // 0.5 to 2.5 seconds delay
  setTimeout(next, delay);
});

app.post('/api/nanobanana', (req, res) => {
  console.log('NanoBanana API call received:', req.body);
  res.json({
    assetId: 'mock_nano_123',
    thumbnail: '/mock/banana1.png',
    duration: 4,
    status: 'success',
    message: 'Mock NanoBanana image generated successfully!'
  });
});

app.post('/api/veo3', (req, res) => {
  console.log('Veo3 API call received:', req.body);
  res.json({
    assetId: 'mock_veo_456',
    thumbnail: '/mock/veo3_preview.mp4',
    duration: 15,
    status: 'success',
    message: 'Mock Veo3 video generated successfully!'
  });
});

app.listen(port, () => {
  console.log(`Mock API server listening at http://localhost:${port}`);
});