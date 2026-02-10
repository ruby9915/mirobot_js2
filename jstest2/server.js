const express = require('express');
const cors = require('cors');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const WebCamAnalyzer = require('./cam');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

// 웹캠 이미지 분석기 인스턴스
const camAnalyzer = new WebCamAnalyzer();

// 로봇 연결 상태 관리
let robotPort = null;
let robotParser = null;
let isConnected = false;
let lastResponse = '';

// 시리얼 데이터 수신 처리
function setupParser(parser) {
  parser.on('data', (data) => {
    console.log('로봇 응답:', data);
    lastResponse = data;
  });
}

// G-code 명령 전송
function sendCommand(command) {
  return new Promise((resolve, reject) => {
    if (!isConnected || !robotPort) {
      reject(new Error('로봇이 연결되지 않았습니다'));
      return;
    }
    robotPort.write(command + '\n', (err) => {
      if (err) {
        console.error('전송 오류:', err.message);
        reject(err);
      } else {
        console.log('전송:', command);
        resolve(true);
      }
    });
  });
}

// ====== API 엔드포인트 ======

// 포트 목록 조회
app.get('/api/mirobot/ports', async (req, res) => {
  try {
    const ports = await SerialPort.list();
    res.json({ success: true, ports });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 로봇 연결
app.post('/api/mirobot/connect', (req, res) => {
  const { port = 'COM3', baudRate = 115200 } = req.body;

  if (isConnected) {
    return res.json({ success: true, message: '이미 연결되어 있습니다' });
  }

  try {
    robotPort = new SerialPort({
      path: port,
      baudRate: baudRate,
      dataBits: 8,
      parity: 'none',
      stopBits: 1
    });

    robotParser = robotPort.pipe(new ReadlineParser({ delimiter: '\r\n' }));
    setupParser(robotParser);

    robotPort.on('open', () => {
      console.log(`Mirobot 연결됨: ${port}`);
      isConnected = true;
      res.json({ success: true, message: `${port}에 연결됨` });
    });

    robotPort.on('error', (err) => {
      console.error('연결 오류:', err.message);
      isConnected = false;
      res.status(500).json({ success: false, message: err.message });
    });

    robotPort.on('close', () => {
      console.log('연결 종료됨');
      isConnected = false;
    });

  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 로봇 연결 해제
app.post('/api/mirobot/disconnect', (req, res) => {
  if (!robotPort || !isConnected) {
    return res.json({ success: true, message: '연결되어 있지 않습니다' });
  }

  robotPort.close((err) => {
    if (err) {
      res.status(500).json({ success: false, message: err.message });
    } else {
      isConnected = false;
      robotPort = null;
      robotParser = null;
      res.json({ success: true, message: '연결 해제됨' });
    }
  });
});

// 연결 상태 확인
app.get('/api/mirobot/status', (req, res) => {
  res.json({
    success: true,
    connected: isConnected,
    lastResponse
  });
});

// 홈으로 이동
app.post('/api/mirobot/home', async (req, res) => {
  try {
    await sendCommand('o105=8');
    res.json({ success: true, message: '홈으로 이동' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 원점으로 이동
app.post('/api/mirobot/zero', async (req, res) => {
  try {
    await sendCommand('M21 G90 G00 X0 Y0 Z0 A0 B0 C0');
    res.json({ success: true, message: '원점으로 이동' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 단일 관절 이동
app.post('/api/mirobot/move-joint', async (req, res) => {
  const { joint, angle } = req.body;
  const joints = { 1: 'X', 2: 'Y', 3: 'Z', 4: 'A', 5: 'B', 6: 'C' };

  if (!joints[joint]) {
    return res.status(400).json({ success: false, message: '관절 번호는 1~6이어야 합니다' });
  }

  try {
    const cmd = `M21 G90 G00 ${joints[joint]}${angle}`;
    await sendCommand(cmd);
    res.json({ success: true, message: `관절${joint} → ${angle}°`, command: cmd });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 전체 관절 이동
app.post('/api/mirobot/move-all', async (req, res) => {
  const { angles } = req.body;

  if (!angles) {
    return res.status(400).json({ success: false, message: '각도 데이터가 필요합니다' });
  }

  try {
    const cmd = `M21 G90 G00 X${angles[1] || 0} Y${angles[2] || 0} Z${angles[3] || 0} A${angles[4] || 0} B${angles[5] || 0} C${angles[6] || 0}`;
    await sendCommand(cmd);
    res.json({ success: true, message: '전체 관절 이동', command: cmd });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GCode 직접 전송
app.post('/api/mirobot/gcode', async (req, res) => {
  const { command } = req.body;

  if (!command) {
    return res.status(400).json({ success: false, message: '명령이 필요합니다' });
  }

  try {
    await sendCommand(command);
    res.json({ success: true, message: `전송: ${command}` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ====== 웹캠 / Ollama Vision API ======

// 웹캠 캡처 이미지 분석 (Ollama Vision)
app.post('/api/camera/analyze', async (req, res) => {
  const { image, prompt, numPredict = 4096 } = req.body;

  if (!image) {
    return res.status(400).json({ success: false, message: 'Base64 이미지가 필요합니다' });
  }

  try {
    console.log(`📷 이미지 분석 요청... (max tokens: ${numPredict})`);
    const result = await camAnalyzer.analyzeImage(image, prompt, numPredict);
    console.log('✅ 분석 완료');
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Ollama 상태 확인
app.get('/api/camera/status', async (req, res) => {
  try {
    const status = await camAnalyzer.checkOllamaStatus();
    res.json({ success: true, ...status });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 틱택토 보드 인식 (전용 API)
app.post('/api/camera/recognize-board', async (req, res) => {
  const { image, prompt } = req.body;

  if (!image) {
    return res.status(400).json({ success: false, message: 'Base64 이미지가 필요합니다' });
  }

  try {
    console.log('🎯 틱택토 보드 인식 요청...');
    const result = await camAnalyzer.analyzeImage(image, prompt, 2048);
    console.log('✅ 보드 인식 완료:', result.slice(0, 80));
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 서버 시작
app.listen(PORT, () => {
  console.log(`\n🤖 Mirobot API 서버 실행 중: http://localhost:${PORT}`);
  console.log(`\n사용 가능한 API:`);
  console.log(`  GET  /api/mirobot/ports       - 포트 목록`);
  console.log(`  POST /api/mirobot/connect      - 연결`);
  console.log(`  POST /api/mirobot/disconnect   - 연결 해제`);
  console.log(`  GET  /api/mirobot/status       - 상태 확인`);
  console.log(`  POST /api/mirobot/home         - 홈으로 이동`);
  console.log(`  POST /api/mirobot/zero         - 원점으로 이동`);
  console.log(`  POST /api/mirobot/move-joint   - 단일 관절 이동`);
  console.log(`  POST /api/mirobot/move-all     - 전체 관절 이동`);
  console.log(`  POST /api/mirobot/gcode        - GCode 직접 전송`);
  console.log(`  POST /api/camera/analyze       - 웹캠 이미지 분석 (Ollama Vision)`);
  console.log(`  POST /api/camera/recognize-board - 틱택토 보드 인식`);
  console.log(`  GET  /api/camera/status        - Ollama/카메라 상태 확인\n`);
});
