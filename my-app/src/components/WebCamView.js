import { useState, useRef, useCallback, useEffect } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './WebCamView.css';

const API_BASE_URL = 'http://localhost:3001/api/camera';

function WebCamView() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [streaming, setStreaming] = useState(false);
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [capturedImage, setCapturedImage] = useState(null);
  const [analysisResult, setAnalysisResult] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [prompt, setPrompt] = useState('이 이미지에 무엇이 보이나요? 한국어로 답해주세요.');
  const [maxTokens, setMaxTokens] = useState(4096);
  const [ollamaStatus, setOllamaStatus] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);
  // 자동 모드 상태
  const [autoMode, setAutoMode] = useState('off'); // 'off' | 'change' | 'interval'
  const [autoInterval, setAutoInterval] = useState(5); // 초 단위
  const [sensitivity, setSensitivity] = useState(15); // 변화 감지 민감도 (%)
  const [changePercent, setChangePercent] = useState(0); // 현재 변화율
  const [autoLog, setAutoLog] = useState([]);
  const prevFrameRef = useRef(null);
  const autoTimerRef = useRef(null);
  const analyzingRef = useRef(false);
  const compareCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const { addLog } = useApiLog();

  // Ollama 상태 확인
  useEffect(() => {
    checkOllamaStatus();
  }, []);

  const checkOllamaStatus = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/status`);
      const data = await res.json();
      setOllamaStatus(data);
    } catch {
      setOllamaStatus({ online: false });
    }
  };

  // AI 연결 테스트
  const runConnectionTest = async () => {
    setTesting(true);
    setTestResult(null);
    const results = [];

    // 1. 백엔드 서버 확인
    try {
      const res = await fetch('http://localhost:3001/api/mirobot/status');
      if (res.ok) {
        results.push({ name: 'Express 백엔드 (3001)', ok: true });
      } else {
        results.push({ name: 'Express 백엔드 (3001)', ok: false, msg: `HTTP ${res.status}` });
      }
    } catch {
      results.push({ name: 'Express 백엔드 (3001)', ok: false, msg: '연결 불가' });
    }

    // 2. Ollama 서버 확인
    try {
      const res = await fetch('http://localhost:11434/api/tags');
      if (res.ok) {
        const data = await res.json();
        const models = (data.models || []).map(m => m.name);
        const hasVision = models.some(m => m.includes('qwen3-vl'));
        results.push({ name: 'Ollama 서버 (11434)', ok: true, msg: `모델: ${models.length}개` });
        results.push({ name: 'Vision 모델 (qwen3-vl)', ok: hasVision, msg: hasVision ? '사용 가능' : '모델 없음' });
      } else {
        results.push({ name: 'Ollama 서버 (11434)', ok: false, msg: `HTTP ${res.status}` });
      }
    } catch {
      results.push({ name: 'Ollama 서버 (11434)', ok: false, msg: '연결 불가' });
    }

    // 3. 카메라 확인
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === 'videoinput');
      results.push({ name: '카메라 장치', ok: cams.length > 0, msg: `${cams.length}개 감지` });
    } catch {
      results.push({ name: '카메라 장치', ok: false, msg: '접근 불가' });
    }

    setTestResult(results);
    setTesting(false);
    addLog(LOG_TYPES.RESPONSE, '🧪 연결 테스트 완료', results);
  };

  // 카메라 장치 목록 가져오기
  const getDevices = useCallback(async () => {
    try {
      // 먼저 권한을 요청 (장치 목록을 가져오려면 권한 필요)
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
      tempStream.getTracks().forEach(t => t.stop());

      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = allDevices.filter(d => d.kind === 'videoinput');
      setDevices(videoDevices);

      // 기본: 외장 카메라 우선 선택 (USB2.0 PC CAMERA 등)
      const external = videoDevices.find(d =>
        d.label.toLowerCase().includes('usb') ||
        d.label.toLowerCase().includes('pc camera') ||
        d.label.toLowerCase().includes('external')
      );
      if (external) {
        setSelectedDevice(external.deviceId);
      } else if (videoDevices.length > 0) {
        setSelectedDevice(videoDevices[0].deviceId);
      }
    } catch (err) {
      console.error('카메라 장치 목록 오류:', err);
      addLog(LOG_TYPES.ERROR, '카메라 접근 권한이 필요합니다');
    }
  }, [addLog]);

  useEffect(() => {
    getDevices();
  }, [getDevices]);

  // 카메라 시작
  const startCamera = async () => {
    try {
      const constraints = {
        video: selectedDevice
          ? { deviceId: { exact: selectedDevice }, width: 640, height: 480 }
          : { width: 640, height: 480 }
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      setStreaming(true);
      addLog(LOG_TYPES.RESPONSE, '📷 카메라 시작됨');
    } catch (err) {
      console.error('카메라 시작 오류:', err);
      addLog(LOG_TYPES.ERROR, `카메라 시작 실패: ${err.message}`);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreaming(false);
    addLog(LOG_TYPES.RESPONSE, '📷 카메라 정지됨');
  };

  // 스냅샷 캡처
  const captureSnapshot = () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    setCapturedImage(dataUrl);
    setAnalysisResult('');
    addLog(LOG_TYPES.RESPONSE, '📸 스냅샷 캡처 완료');
  };

  // Ollama Vision으로 이미지 분석
  const analyzeImage = async () => {
    if (!capturedImage) return;

    setAnalyzing(true);
    setAnalysisResult('분석 중...');
    addLog(LOG_TYPES.REQUEST, `POST ${API_BASE_URL}/analyze`, { prompt });

    try {
      const res = await fetch(`${API_BASE_URL}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: capturedImage, prompt, numPredict: maxTokens })
      });

      const data = await res.json();

      if (data.success) {
        setAnalysisResult(data.result);
        addLog(LOG_TYPES.RESPONSE, '✅ 분석 완료', { result: data.result });
      } else {
        setAnalysisResult(`❌ 분석 실패: ${data.message}`);
        addLog(LOG_TYPES.ERROR, data.message);
      }
    } catch (err) {
      setAnalysisResult(`❌ 오류: ${err.message}`);
      addLog(LOG_TYPES.ERROR, err.message);
    }

    setAnalyzing(false);
  };

  // 컴포넌트 언마운트 시 카메라 정지
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (autoTimerRef.current) {
        clearInterval(autoTimerRef.current);
      }
    };
  }, []);

  // 프레임 캡처 (내부용, state 업데이트 없이 base64 반환)
  const captureFrame = () => {
    if (!videoRef.current || !canvasRef.current) return null;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.8);
  };

  // 두 프레임 비교하여 변화율 계산 (0~100%)
  const compareFrames = (frame1, frame2) => {
    return new Promise((resolve) => {
      if (!frame1 || !frame2) { resolve(100); return; }

      const img1 = new Image();
      const img2 = new Image();
      let loaded = 0;

      const onLoad = () => {
        loaded++;
        if (loaded < 2) return;

        // 작은 크기로 비교 (성능)
        const w = 160, h = 120;
        const c1 = document.createElement('canvas');
        const c2 = document.createElement('canvas');
        c1.width = c2.width = w;
        c1.height = c2.height = h;
        const ctx1 = c1.getContext('2d');
        const ctx2 = c2.getContext('2d');
        ctx1.drawImage(img1, 0, 0, w, h);
        ctx2.drawImage(img2, 0, 0, w, h);

        const d1 = ctx1.getImageData(0, 0, w, h).data;
        const d2 = ctx2.getImageData(0, 0, w, h).data;

        let diffCount = 0;
        const totalPixels = w * h;
        const threshold = 30; // 픽셀 차이 임계값

        for (let i = 0; i < d1.length; i += 4) {
          const dr = Math.abs(d1[i] - d2[i]);
          const dg = Math.abs(d1[i + 1] - d2[i + 1]);
          const db = Math.abs(d1[i + 2] - d2[i + 2]);
          if ((dr + dg + db) / 3 > threshold) diffCount++;
        }

        resolve(Math.round((diffCount / totalPixels) * 100));
      };

      img1.onload = onLoad;
      img2.onload = onLoad;
      img1.src = frame1;
      img2.src = frame2;
    });
  };

  // 자동 분석 실행 (내부)
  const runAutoAnalysis = async (frameData) => {
    if (analyzingRef.current) return;
    analyzingRef.current = true;
    setAnalyzing(true);
    setCapturedImage(frameData);
    setAnalysisResult('자동 분석 중...');

    try {
      const res = await fetch(`${API_BASE_URL}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: frameData, prompt, numPredict: maxTokens })
      });
      const data = await res.json();

      if (data.success) {
        setAnalysisResult(data.result);
        const time = new Date().toLocaleTimeString();
        setAutoLog(prev => [...prev.slice(-9), { time, result: data.result.slice(0, 80) }]);
        addLog(LOG_TYPES.RESPONSE, '🔄 자동 분석 완료', { result: data.result });
      } else {
        setAnalysisResult(`❌ ${data.message}`);
      }
    } catch (err) {
      setAnalysisResult(`❌ ${err.message}`);
    }

    analyzingRef.current = false;
    setAnalyzing(false);
  };

  // 자동 모드 시작/중지
  useEffect(() => {
    if (autoTimerRef.current) {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }

    if (autoMode === 'off' || !streaming) return;

    const intervalMs = autoMode === 'interval' ? autoInterval * 1000 : 2000; // 변화감지는 2초마다 체크

    autoTimerRef.current = setInterval(async () => {
      const currentFrame = captureFrame();
      if (!currentFrame) return;

      if (autoMode === 'interval') {
        // 주기적 모드: 무조건 분석
        await runAutoAnalysis(currentFrame);
      } else if (autoMode === 'change') {
        // 변화 감지 모드: 변화율 비교 후 분석
        const diff = await compareFrames(prevFrameRef.current, currentFrame);
        setChangePercent(diff);

        if (diff >= sensitivity) {
          addLog(LOG_TYPES.RESPONSE, `🔔 변화 감지: ${diff}% (임계: ${sensitivity}%)`);
          await runAutoAnalysis(currentFrame);
        }
      }

      prevFrameRef.current = currentFrame;
    }, intervalMs);

    return () => {
      if (autoTimerRef.current) {
        clearInterval(autoTimerRef.current);
      }
    };
  }, [autoMode, streaming, autoInterval, sensitivity, prompt, maxTokens]);

  return (
    <div className="webcam-view">
      <h1>📷 웹캠 &amp; AI 분석</h1>

      {/* AI 연결 테스트 */}
      <div className="test-section">
        <button className="test-btn" onClick={runConnectionTest} disabled={testing}>
          {testing ? '테스트 중...' : '🧪 연결 테스트'}
        </button>
        {testResult && (
          <div className="test-results">
            {testResult.map((r, i) => (
              <div key={i} className={`test-item ${r.ok ? 'pass' : 'fail'}`}>
                <span>{r.ok ? '✅' : '❌'} {r.name}</span>
                {r.msg && <span className="test-msg">{r.msg}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ollama 상태 */}
      <div className={`ollama-status ${ollamaStatus?.online ? 'online' : 'offline'}`}>
        <span>
          {ollamaStatus?.online ? '🟢 Ollama 연결됨' : '🔴 Ollama 미연결'}
        </span>
        {ollamaStatus?.hasVisionModel && <span className="vision-badge">Vision OK</span>}
        <button className="refresh-btn" onClick={checkOllamaStatus}>🔄</button>
      </div>

      {/* 카메라 선택 & 제어 */}
      <div className="camera-controls">
        <div className="device-select">
          <label>카메라:</label>
          <select
            value={selectedDevice}
            onChange={(e) => setSelectedDevice(e.target.value)}
            disabled={streaming}
          >
            {devices.length === 0 && <option value="">카메라 없음</option>}
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `카메라 ${i + 1}`}
              </option>
            ))}
          </select>
        </div>
        <div className="camera-buttons">
          {!streaming ? (
            <button onClick={startCamera} className="cam-btn start" disabled={devices.length === 0}>
              ▶️ 카메라 시작
            </button>
          ) : (
            <button onClick={stopCamera} className="cam-btn stop">
              ⏹️ 카메라 정지
            </button>
          )}
          <button onClick={captureSnapshot} className="cam-btn capture" disabled={!streaming}>
            📸 캡처
          </button>
        </div>
      </div>

      {/* 비디오 + 캡처 영역 */}
      <div className="camera-view-area">
        <div className="video-container">
          <h3>실시간 영상</h3>
          <video ref={videoRef} autoPlay playsInline muted className="video-feed" />
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          {!streaming && <div className="video-placeholder">카메라를 시작하세요</div>}
        </div>

        <div className="capture-container">
          <h3>캡처 이미지</h3>
          {capturedImage ? (
            <img src={capturedImage} alt="캡처된 이미지" className="captured-image" />
          ) : (
            <div className="capture-placeholder">캡처된 이미지 없음</div>
          )}
        </div>
      </div>

      {/* AI 분석 영역 */}
      <div className="analysis-section">
        <h3>🤖 AI 이미지 분석 (Ollama Vision)</h3>
        <div className="prompt-input">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="분석 프롬프트를 입력하세요..."
            className="prompt-field"
          />
          <button
            onClick={analyzeImage}
            disabled={!capturedImage || analyzing || !ollamaStatus?.online}
            className="analyze-btn"
          >
            {analyzing ? '분석 중...' : '🔍 분석'}
          </button>
        </div>
        <div className="token-control">
          <label>최대 토큰:</label>
          <input
            type="range"
            min={512}
            max={16384}
            step={512}
            value={maxTokens}
            onChange={(e) => setMaxTokens(parseInt(e.target.value))}
            className="token-slider"
          />
          <span className="token-value">{maxTokens.toLocaleString()}</span>
          <div className="token-presets">
            <button className={`token-preset-btn ${maxTokens === 1024 ? 'active' : ''}`} onClick={() => setMaxTokens(1024)}>빠름</button>
            <button className={`token-preset-btn ${maxTokens === 4096 ? 'active' : ''}`} onClick={() => setMaxTokens(4096)}>일반</button>
            <button className={`token-preset-btn ${maxTokens === 8192 ? 'active' : ''}`} onClick={() => setMaxTokens(8192)}>상세</button>
          </div>
        </div>

        {analysisResult && (
          <div className="analysis-result">
            <h4>분석 결과:</h4>
            <pre className="result-text">{analysisResult}</pre>
          </div>
        )}
      </div>

      {/* 자동 모드 섹션 */}
      <div className="auto-section">
        <h3>🔄 자동 감지 모드</h3>
        <div className="auto-mode-select">
          <button
            className={`auto-mode-btn ${autoMode === 'off' ? 'active off' : ''}`}
            onClick={() => setAutoMode('off')}
          >
            ⏹️ 끄기
          </button>
          <button
            className={`auto-mode-btn ${autoMode === 'change' ? 'active change' : ''}`}
            onClick={() => setAutoMode(streaming ? 'change' : 'off')}
            disabled={!streaming}
          >
            👁️ 변화 감지
          </button>
          <button
            className={`auto-mode-btn ${autoMode === 'interval' ? 'active interval' : ''}`}
            onClick={() => setAutoMode(streaming ? 'interval' : 'off')}
            disabled={!streaming}
          >
            ⏱️ 주기적 분석
          </button>
        </div>

        {autoMode !== 'off' && (
          <div className="auto-settings">
            {autoMode === 'change' && (
              <div className="auto-setting-row">
                <label>민감도:</label>
                <input
                  type="range"
                  min={3}
                  max={50}
                  value={sensitivity}
                  onChange={(e) => setSensitivity(parseInt(e.target.value))}
                  className="auto-slider"
                />
                <span className="auto-value">{sensitivity}%</span>
                <div className="change-indicator">
                  <span>변화율:</span>
                  <div className="change-bar-bg">
                    <div
                      className={`change-bar ${changePercent >= sensitivity ? 'triggered' : ''}`}
                      style={{ width: `${Math.min(changePercent, 100)}%` }}
                    />
                    <div className="threshold-line" style={{ left: `${sensitivity}%` }} />
                  </div>
                  <span className="change-value">{changePercent}%</span>
                </div>
              </div>
            )}
            {autoMode === 'interval' && (
              <div className="auto-setting-row">
                <label>간격:</label>
                <input
                  type="range"
                  min={3}
                  max={30}
                  value={autoInterval}
                  onChange={(e) => setAutoInterval(parseInt(e.target.value))}
                  className="auto-slider"
                />
                <span className="auto-value">{autoInterval}초</span>
              </div>
            )}

            {autoLog.length > 0 && (
              <div className="auto-log">
                <h4>자동 분석 기록</h4>
                {autoLog.map((entry, i) => (
                  <div key={i} className="auto-log-entry">
                    <span className="auto-log-time">{entry.time}</span>
                    <span className="auto-log-text">{entry.result}...</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default WebCamView;
