import { useState, useRef, useCallback, useEffect } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './TicTacToeVision.css';

const API_BASE_URL = 'http://localhost:3001/api/camera';

// 빈 보드
const EMPTY_BOARD = Array(9).fill(null);

// 승자 판정
function calculateWinner(squares) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];
  for (const [a, b, c] of lines) {
    if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
      return { winner: squares[a], line: [a, b, c] };
    }
  }
  return null;
}

function TicTacToeVision() {
  // 보드 상태
  const [board, setBoard] = useState([...EMPTY_BOARD]);
  const [winner, setWinner] = useState(null);
  const [winLine, setWinLine] = useState(null);
  const [history, setHistory] = useState([]);

  // 카메라 상태
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [streaming, setStreaming] = useState(false);
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [capturedImage, setCapturedImage] = useState(null);
  const streamRef = useRef(null);

  // AI 분석 상태
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisLog, setAnalysisLog] = useState('');
  const [autoMode, setAutoMode] = useState(false);
  const [autoInterval, setAutoInterval] = useState(8);
  const autoTimerRef = useRef(null);
  const analyzingRef = useRef(false);

  const { addLog } = useApiLog();

  // 카메라 장치 목록
  useEffect(() => {
    (async () => {
      try {
        const tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
        tempStream.getTracks().forEach(t => t.stop());
        const all = await navigator.mediaDevices.enumerateDevices();
        const cams = all.filter(d => d.kind === 'videoinput');
        setDevices(cams);
        const ext = cams.find(d =>
          d.label.toLowerCase().includes('usb') ||
          d.label.toLowerCase().includes('pc camera')
        );
        setSelectedDevice(ext ? ext.deviceId : cams[0]?.deviceId || '');
      } catch (e) {
        console.error('카메라 접근 오류:', e);
      }
    })();
  }, []);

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
    } catch (err) {
      addLog(LOG_TYPES.ERROR, `카메라 시작 실패: ${err.message}`);
    }
  };

  // 카메라 정지
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setStreaming(false);
    setAutoMode(false);
  };

  // 스냅샷 캡처
  const captureFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return null;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.85);
  }, []);

  const handleCapture = () => {
    const img = captureFrame();
    if (img) {
      setCapturedImage(img);
      setAnalysisLog('📸 캡처 완료. 분석 버튼을 누르세요.');
    }
  };

  // AI로 보드 상태 인식
  const recognizeBoard = async (imageData) => {
    if (!imageData) return;
    if (analyzingRef.current) return;
    analyzingRef.current = true;
    setAnalyzing(true);
    setAnalysisLog('🔍 틱택토 보드 인식 중...');

    const prompt = `Analyze this photo of a Tic-Tac-Toe board.
Read each cell from left to right, top to bottom (9 cells total).
For each cell: "X" for X mark, "O" for O/circle mark, null for empty.

Respond with ONLY a JSON array of 9 elements. Example:
["X", "O", null, null, "X", null, "O", null, null]

IMPORTANT: Output ONLY the JSON array, nothing else.`;

    try {
      const res = await fetch(`${API_BASE_URL}/recognize-board`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: imageData,
          prompt
        })
      });

      const data = await res.json();
      const responseText = data.result || '';

      addLog(LOG_TYPES.RESPONSE, '보드 인식 응답', { raw: responseText });

      // JSON 배열 파싱
      const match = responseText.match(/\[[\s\S]*?\]/);
      if (match) {
        let parsed = JSON.parse(match[0]);

        // 유효성 검사
        if (Array.isArray(parsed) && parsed.length === 9) {
          const newBoard = parsed.map(cell => {
            if (cell === 'X' || cell === 'x') return 'X';
            if (cell === 'O' || cell === 'o' || cell === '0') return 'O';
            return null;
          });

          // 보드 업데이트
          setBoard(newBoard);
          const time = new Date().toLocaleTimeString();
          setHistory(prev => [...prev.slice(-9), { time, board: [...newBoard] }]);

          // 승자 체크
          const result = calculateWinner(newBoard);
          if (result) {
            setWinner(result.winner);
            setWinLine(result.line);
            setAnalysisLog(`🏆 ${result.winner} 승리!`);
          } else if (newBoard.every(c => c !== null)) {
            setWinner('draw');
            setWinLine(null);
            setAnalysisLog('🤝 무승부!');
          } else {
            const xCount = newBoard.filter(c => c === 'X').length;
            const oCount = newBoard.filter(c => c === 'O').length;
            setAnalysisLog(`✅ 인식 완료 — X: ${xCount}개, O: ${oCount}개, 빈칸: ${9 - xCount - oCount}개`);
            setWinner(null);
            setWinLine(null);
          }
        } else {
          setAnalysisLog('⚠️ 9칸 보드를 인식하지 못했습니다. 다시 캡처해주세요.');
        }
      } else {
        setAnalysisLog(`⚠️ 보드 파싱 실패. 응답: ${responseText.slice(0, 100)}`);
      }
    } catch (err) {
      setAnalysisLog(`❌ 오류: ${err.message}`);
      addLog(LOG_TYPES.ERROR, err.message);
    }

    analyzingRef.current = false;
    setAnalyzing(false);
  };

  // 캡처 + 인식 한 번에
  const captureAndRecognize = async () => {
    const img = captureFrame();
    if (img) {
      setCapturedImage(img);
      await recognizeBoard(img);
    }
  };

  // 자동 모드
  useEffect(() => {
    if (autoTimerRef.current) {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }

    if (!autoMode || !streaming) return;

    autoTimerRef.current = setInterval(() => {
      captureAndRecognize();
    }, autoInterval * 1000);

    return () => {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, [autoMode, streaming, autoInterval]);

  // 보드 리셋
  const resetBoard = () => {
    setBoard([...EMPTY_BOARD]);
    setWinner(null);
    setWinLine(null);
    setAnalysisLog('');
    setHistory([]);
  };

  // 수동으로 셀 클릭 (디버깅/수정용)
  const handleCellClick = (index) => {
    if (winner) return;
    const newBoard = [...board];
    if (newBoard[index] === null) newBoard[index] = 'X';
    else if (newBoard[index] === 'X') newBoard[index] = 'O';
    else newBoard[index] = null;
    setBoard(newBoard);

    const result = calculateWinner(newBoard);
    if (result) {
      setWinner(result.winner);
      setWinLine(result.line);
    } else if (newBoard.every(c => c !== null)) {
      setWinner('draw');
    } else {
      setWinner(null);
      setWinLine(null);
    }
  };

  // 언마운트 정리
  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, []);

  return (
    <div className="ttt-vision">
      <h1>🎯 틱택토 비전</h1>
      <p className="ttt-subtitle">카메라로 실제 틱택토 판을 찍어 가상 보드에 반영합니다</p>

      <div className="ttt-vision-layout">
        {/* 왼쪽: 가상 보드 */}
        <div className="ttt-board-section">
          <h3>가상 보드</h3>
          <div className="ttt-board">
            {board.map((cell, i) => (
              <button
                key={i}
                className={`ttt-cell ${cell ? `ttt-${cell.toLowerCase()}` : ''} ${winLine?.includes(i) ? 'ttt-win' : ''}`}
                onClick={() => handleCellClick(i)}
                title="클릭하여 수동 변경 (X→O→빈칸)"
              >
                {cell || ''}
              </button>
            ))}
          </div>

          {/* 상태 표시 */}
          <div className="ttt-status">
            {winner === 'draw' ? (
              <span className="ttt-draw">🤝 무승부</span>
            ) : winner ? (
              <span className="ttt-winner">🏆 {winner} 승리!</span>
            ) : (
              <span className="ttt-info">
                X: {board.filter(c => c === 'X').length} | O: {board.filter(c => c === 'O').length} | 빈칸: {board.filter(c => c === null).length}
              </span>
            )}
          </div>

          <button className="ttt-reset-btn" onClick={resetBoard}>🔄 초기화</button>

          {/* 수동 수정 안내 */}
          <p className="ttt-hint">💡 셀 클릭으로 수동 수정 가능 (X → O → 빈칸)</p>
        </div>

        {/* 오른쪽: 카메라 */}
        <div className="ttt-camera-section">
          <h3>카메라</h3>

          {/* 카메라 선택 */}
          <div className="ttt-cam-controls">
            <select
              value={selectedDevice}
              onChange={(e) => setSelectedDevice(e.target.value)}
              disabled={streaming}
              className="ttt-cam-select"
            >
              {devices.length === 0 && <option value="">카메라 없음</option>}
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `카메라 ${i + 1}`}
                </option>
              ))}
            </select>
            {!streaming ? (
              <button onClick={startCamera} className="ttt-cam-btn start" disabled={!devices.length}>
                ▶️ 시작
              </button>
            ) : (
              <button onClick={stopCamera} className="ttt-cam-btn stop">
                ⏹️ 정지
              </button>
            )}
          </div>

          {/* 비디오 */}
          <div className="ttt-video-wrap">
            <video ref={videoRef} autoPlay playsInline muted className="ttt-video" />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
            {!streaming && <div className="ttt-video-ph">카메라를 시작하세요</div>}
          </div>

          {/* 캡처/분석 버튼 */}
          <div className="ttt-action-buttons">
            <button onClick={handleCapture} disabled={!streaming} className="ttt-action-btn capture">
              📸 캡처
            </button>
            <button
              onClick={() => recognizeBoard(capturedImage)}
              disabled={!capturedImage || analyzing}
              className="ttt-action-btn analyze"
            >
              {analyzing ? '인식 중...' : '🔍 보드 인식'}
            </button>
            <button
              onClick={captureAndRecognize}
              disabled={!streaming || analyzing}
              className="ttt-action-btn both"
            >
              {analyzing ? '처리 중...' : '📸+🔍 캡처 & 인식'}
            </button>
          </div>

          {/* 캡처된 이미지 미리보기 */}
          {capturedImage && (
            <div className="ttt-captured-preview">
              <img src={capturedImage} alt="캡처" className="ttt-captured-img" />
            </div>
          )}

          {/* 자동 모드 */}
          <div className="ttt-auto-section">
            <label className="ttt-auto-toggle">
              <input
                type="checkbox"
                checked={autoMode}
                onChange={(e) => setAutoMode(e.target.checked && streaming)}
                disabled={!streaming}
              />
              🔄 자동 인식 모드
            </label>
            {autoMode && (
              <div className="ttt-auto-config">
                <label>간격:</label>
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={autoInterval}
                  onChange={(e) => setAutoInterval(parseInt(e.target.value))}
                />
                <span>{autoInterval}초</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 분석 로그 */}
      {analysisLog && (
        <div className={`ttt-analysis-log ${winner ? 'has-winner' : ''}`}>
          {analysisLog}
        </div>
      )}

      {/* 인식 기록 */}
      {history.length > 0 && (
        <div className="ttt-history">
          <h4>📝 인식 기록</h4>
          <div className="ttt-history-list">
            {history.map((entry, i) => (
              <div
                key={i}
                className="ttt-history-entry"
                onClick={() => {
                  setBoard([...entry.board]);
                  const result = calculateWinner(entry.board);
                  setWinner(result?.winner || (entry.board.every(c => c) ? 'draw' : null));
                  setWinLine(result?.line || null);
                }}
                title="클릭하여 이 상태로 복원"
              >
                <span className="ttt-history-time">{entry.time}</span>
                <div className="ttt-history-mini">
                  {entry.board.map((cell, j) => (
                    <span key={j} className={`ttt-mini-cell ${cell ? `ttt-mini-${cell.toLowerCase()}` : ''}`}>
                      {cell || '·'}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default TicTacToeVision;
