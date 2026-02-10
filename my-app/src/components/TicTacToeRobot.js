import { useState, useEffect, useCallback, useRef } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './TicTacToeRobot.css';

const MIROBOT_API = 'http://localhost:3001/api/mirobot';
const OLLAMA_API = 'http://localhost:11434/api';
const CAMERA_API = 'http://localhost:3001/api/camera';

// 프리셋 1~9: 틱택토 보드 위치에 대응하는 로봇 팔 각도
const BOARD_PRESETS = {
  1: { name: '좌상', angles: { 1: -10, 2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
  2: { name: '중상', angles: { 1: 0,   2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
  3: { name: '우상', angles: { 1: 8,   2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
  4: { name: '좌중', angles: { 1: -7,  2: 50, 3: -10, 4: 0, 5: -35, 6: 0  } },
  5: { name: '정중', angles: { 1: 0,   2: 55, 3: -20, 4: 0, 5: -30, 6: 10 } },
  6: { name: '우중', angles: { 1: 7,   2: 60, 3: -25, 4: 0, 5: -25, 6: 0  } },
  7: { name: '좌하', angles: { 1: -7,  2: 70, 3: -42, 4: 0, 5: -30, 6: 0  } },
  8: { name: '중하', angles: { 1: 0,   2: 70, 3: -41, 4: 0, 5: -30, 6: 0  } },
  9: { name: '우하', angles: { 1: 7,   2: 70, 3: -42, 4: 0, 5: -30, 6: 0  } },
};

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

function TicTacToeRobot() {
  // 게임 상태
  const [board, setBoard] = useState(Array(9).fill(null));
  const [isXNext, setIsXNext] = useState(true);
  const [winner, setWinner] = useState(null);
  const [winLine, setWinLine] = useState(null);
  const [gameOver, setGameOver] = useState(false);

  // 로봇 상태
  const [robotConnected, setRobotConnected] = useState(false);
  const [robotPort, setRobotPort] = useState('COM3');
  const [robotMoving, setRobotMoving] = useState(false);
  const [robotStatus, setRobotStatus] = useState('');
  const [lastMovedPosition, setLastMovedPosition] = useState(null);
  const [moveLog, setMoveLog] = useState([]);

  // AI 상태
  const [aiThinking, setAiThinking] = useState(false);
  const [selectedModel, setSelectedModel] = useState('qwen3-vl:8b-thinking');
  const [availableModels, setAvailableModels] = useState([]);
  const [aiComment, setAiComment] = useState(''); // AI 피드백 코멘트

  // 설정
  const [autoRobotMove, setAutoRobotMove] = useState(true); // AI 착수 시 자동으로 로봇 이동
  const [playerRobotMove, setPlayerRobotMove] = useState(false); // 플레이어 착수 시에도 로봇 이동
  const [moveDelay, setMoveDelay] = useState(1000); // 로봇 이동 후 대기 시간(ms)
  const [aiNumPredict, setAiNumPredict] = useState(120); // AI 최대 토큰 수 (착수+코멘트)
  const [aiTemperature, setAiTemperature] = useState(0.3); // AI 온도

  // 카메라 모니터링 상태
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const autoTimerRef = useRef(null);
  const analyzingRef = useRef(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [capturedImage, setCapturedImage] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisLog, setAnalysisLog] = useState('');
  const [autoRecognize, setAutoRecognize] = useState(false);
  const [autoRecognizeInterval, setAutoRecognizeInterval] = useState(8);
  const [autoCountdown, setAutoCountdown] = useState(0);
  const countdownRef = useRef(null);
  const [visionBoardSync, setVisionBoardSync] = useState(false); // 비전 인식 결과를 게임 보드에 반영

  const { addLog } = useApiLog();
  const gameOverRef = useRef(false);

  // ref 동기화
  useEffect(() => { gameOverRef.current = gameOver; }, [gameOver]);

  // 카메라 장치 목록 가져오기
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
      setAnalysisLog('📹 카메라 스트리밍 시작');
      addLog(LOG_TYPES.RESPONSE, '카메라 스트리밍 시작');
    } catch (err) {
      setAnalysisLog(`❌ 카메라 시작 실패: ${err.message}`);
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
    setAutoRecognize(false);
    setAnalysisLog('카메라 정지됨');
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
      setAnalysisLog('📸 캡처 완료. 보드 인식 버튼을 누르세요.');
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
      const res = await fetch(`${CAMERA_API}/recognize-board`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: imageData, prompt })
      });

      const data = await res.json();
      const responseText = data.result || '';
      addLog(LOG_TYPES.RESPONSE, '보드 인식 응답', { raw: responseText });

      const match = responseText.match(/\[[\s\S]*?\]/);
      if (match) {
        let parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed) && parsed.length === 9) {
          const recognizedBoard = parsed.map(cell => {
            if (cell === 'X' || cell === 'x') return 'X';
            if (cell === 'O' || cell === 'o' || cell === '0') return 'O';
            return null;
          });

          const xCount = recognizedBoard.filter(c => c === 'X').length;
          const oCount = recognizedBoard.filter(c => c === 'O').length;
          setAnalysisLog(`✅ 인식 완료 — X: ${xCount}개, O: ${oCount}개, 빈칸: ${9 - xCount - oCount}개`);

          // 비전 동기화 모드일 때만 게임 보드에 반영
          if (visionBoardSync) {
            setBoard(recognizedBoard);
            const result = calculateWinner(recognizedBoard);
            if (result) {
              setWinner(result.winner);
              setWinLine(result.line);
            } else if (recognizedBoard.every(c => c !== null)) {
              setWinner('draw');
              setGameOver(true);
            }
          }
        } else {
          setAnalysisLog('⚠️ 9칸 보드를 인식하지 못했습니다.');
        }
      } else {
        setAnalysisLog(`⚠️ 보드 파싱 실패. 응답: ${responseText.slice(0, 100)}`);
      }
    } catch (err) {
      setAnalysisLog(`❌ 인식 오류: ${err.message}`);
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

  // 자동 인식 모드
  useEffect(() => {
    if (autoTimerRef.current) {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    if (!autoRecognize || !streaming) {
      setAutoCountdown(0);
      return;
    }
    setAutoCountdown(autoRecognizeInterval);
    // 1초마다 카운트다운
    countdownRef.current = setInterval(() => {
      setAutoCountdown(prev => (prev > 1 ? prev - 1 : autoRecognizeInterval));
    }, 1000);
    // 인식 실행 타이머
    autoTimerRef.current = setInterval(() => {
      captureAndRecognize();
      setAutoCountdown(autoRecognizeInterval);
    }, autoRecognizeInterval * 1000);
    return () => {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [autoRecognize, streaming, autoRecognizeInterval]);

  // 카메라 언마운트 정리
  useEffect(() => {
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, []);

  // Ollama 모델 목록
  useEffect(() => {
    fetch(`${OLLAMA_API}/tags`)
      .then(res => res.json())
      .then(data => {
        const models = data.models?.map(m => m.name) || [];
        setAvailableModels(models);
      })
      .catch(() => {});
  }, []);

  // 로봇 연결
  const connectRobot = async () => {
    setRobotStatus('🔄 연결 중...');
    try {
      const res = await fetch(`${MIROBOT_API}/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port: robotPort, baudRate: 115200 })
      });
      const data = await res.json();
      if (res.ok) {
        setRobotConnected(true);
        setRobotStatus('✅ 로봇 연결됨');
        addLog(LOG_TYPES.RESPONSE, '로봇 연결 성공', data);
      } else {
        setRobotStatus(`❌ 연결 실패: ${data.message}`);
      }
    } catch (err) {
      setRobotStatus(`❌ 연결 오류: ${err.message}`);
    }
  };

  // 로봇 해제
  const disconnectRobot = async () => {
    try {
      await fetch(`${MIROBOT_API}/disconnect`, { method: 'POST' });
      setRobotConnected(false);
      setRobotStatus('연결 해제됨');
    } catch (err) {
      setRobotStatus(`❌ 해제 오류: ${err.message}`);
    }
  };

  // 로봇 팔을 특정 보드 위치로 이동
  const moveRobotToPosition = async (position) => {
    if (!robotConnected) {
      setRobotStatus('⚠️ 로봇이 연결되지 않았습니다');
      return false;
    }

    const preset = BOARD_PRESETS[position];
    if (!preset) return false;

    setRobotMoving(true);
    setLastMovedPosition(position);
    setRobotStatus(`🤖 위치${position} (${preset.name})으로 이동 중...`);

    addLog(LOG_TYPES.REQUEST, `POST ${MIROBOT_API}/move-all`, { position, preset: preset.name, angles: preset.angles });

    try {
      const res = await fetch(`${MIROBOT_API}/move-all`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ angles: preset.angles })
      });
      const data = await res.json();

      if (res.ok) {
        setRobotStatus(`✅ 위치${position} (${preset.name}) 이동 완료 → 원점 복귀 중...`);
        addLog(LOG_TYPES.RESPONSE, `로봇 이동 완료: 위치${position}`, data);
        // 이동 후 대기
        await new Promise(resolve => setTimeout(resolve, moveDelay));

        // 원점 복귀
        try {
          await fetch(`${MIROBOT_API}/zero`, { method: 'POST' });
          setRobotStatus(`✅ 위치${position} 완료 → 원점 복귀 완료`);
          addLog(LOG_TYPES.RESPONSE, '원점 복귀 완료');
          await new Promise(resolve => setTimeout(resolve, moveDelay));
        } catch (e) {
          setRobotStatus(`⚠️ 원점 복귀 실패: ${e.message}`);
        }

        setRobotMoving(false);
        return true;
      } else {
        setRobotStatus(`❌ 이동 실패: ${data.message}`);
        setRobotMoving(false);
        return false;
      }
    } catch (err) {
      setRobotStatus(`❌ 이동 오류: ${err.message}`);
      addLog(LOG_TYPES.ERROR, `로봇 이동 오류: ${err.message}`);
      setRobotMoving(false);
      return false;
    }
  };

  // AI 착수 요청 (Ollama)
  const getAiMove = useCallback(async (currentBoard) => {
    const emptySquares = currentBoard
      .map((val, idx) => val === null ? idx + 1 : null)
      .filter(val => val !== null);

    if (emptySquares.length === 0) return null;

    const visualBoard = currentBoard.map((val, idx) => {
      if (val === 'X') return 'X';
      if (val === 'O') return 'O';
      return (idx + 1).toString();
    });

    const prompt = `Tic-Tac-Toe game. You are O, opponent is X.

Board (numbers = empty, X/O = taken):
 ${visualBoard[0]} | ${visualBoard[1]} | ${visualBoard[2]}
---+---+---
 ${visualBoard[3]} | ${visualBoard[4]} | ${visualBoard[5]}
---+---+---
 ${visualBoard[6]} | ${visualBoard[7]} | ${visualBoard[8]}

Available positions: ${emptySquares.join(', ')}

Reply in this EXACT format (2 lines only):
MOVE: <one number from ${emptySquares.join(', ')}>
COMMENT: <한국어로 상대방의 마지막 수에 대한 짧은 코멘트와 자신의 전략을 한 문장으로>

Example:
MOVE: 5
COMMENT: 코너를 잡으셨네요! 저는 중앙으로 반격합니다.`;

    addLog(LOG_TYPES.REQUEST, `POST ${OLLAMA_API}/generate (AI 착수)`, {
      board: currentBoard.map(v => v || '_').join(','),
      available: emptySquares
    });

    try {
      const startTime = Date.now();
      const res = await fetch(`${OLLAMA_API}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: selectedModel,
          prompt,
          stream: false,
          options: { num_predict: aiNumPredict, temperature: aiTemperature }
        })
      });

      const data = await res.json();
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);

      // thinking 모델: response가 비어있으면 thinking 필드 확인
      const responseText = data.response || data.thinking || '';
      let aiMove = null;
      let comment = '';

      // MOVE: N 형식 파싱
      const moveMatch = responseText.match(/MOVE:\s*([1-9])/i);
      const commentMatch = responseText.match(/COMMENT:\s*(.+)/i);

      if (moveMatch) {
        const pos = parseInt(moveMatch[1]) - 1;
        if (currentBoard[pos] === null) {
          aiMove = pos;
        }
      }

      // MOVE 형식이 안 맞으면 기존 방식으로 폴백
      if (aiMove === null) {
        const numbers = responseText.match(/[1-9]/g);
        if (numbers) {
          for (const num of numbers) {
            const pos = parseInt(num) - 1;
            if (currentBoard[pos] === null) {
              aiMove = pos;
              break;
            }
          }
        }
      }

      if (commentMatch) {
        comment = commentMatch[1].trim();
      }

      // 스마트 폴백
      if (aiMove === null) {
        addLog(LOG_TYPES.ERROR, 'AI 응답 무효, 폴백 로직 사용');

        // 1. AI 승리 가능
        for (let i of emptySquares) {
          const test = [...currentBoard];
          test[i - 1] = 'O';
          if (calculateWinner(test)?.winner === 'O') { aiMove = i - 1; break; }
        }
        // 2. 상대 승리 차단
        if (aiMove === null) {
          for (let i of emptySquares) {
            const test = [...currentBoard];
            test[i - 1] = 'X';
            if (calculateWinner(test)?.winner === 'X') { aiMove = i - 1; break; }
          }
        }
        // 3. 중앙
        if (aiMove === null && currentBoard[4] === null) aiMove = 4;
        // 4. 코너
        if (aiMove === null) {
          const corners = [0, 2, 6, 8].filter(i => currentBoard[i] === null);
          if (corners.length > 0) aiMove = corners[Math.floor(Math.random() * corners.length)];
        }
        // 5. 아무거나
        if (aiMove === null) aiMove = emptySquares[0] - 1;
      } else {
        addLog(LOG_TYPES.RESPONSE, `AI 착수: 위치${aiMove + 1} (${duration}s)`, {
          raw: responseText.substring(0, 200),
          comment: comment || '(코멘트 없음)'
        });
      }

      return { move: aiMove, comment };
    } catch (err) {
      addLog(LOG_TYPES.ERROR, `AI 요청 실패: ${err.message}`);
      // 폴백
      return { move: emptySquares[0] - 1, comment: '' };
    }
  }, [selectedModel, addLog]);

  // 플레이어 착수 처리
  const handlePlayerMove = async (index) => {
    if (board[index] || winner || gameOver || aiThinking || robotMoving) return;

    const newBoard = [...board];
    newBoard[index] = 'X';
    setBoard(newBoard);

    const position = index + 1; // 1-based
    addMoveLog('X', position);

    // 플레이어 착수 시 로봇 이동 (옵션)
    if (playerRobotMove && robotConnected) {
      await moveRobotToPosition(position);
    }

    // 승자 확인
    const result = calculateWinner(newBoard);
    if (result) {
      setWinner(result.winner);
      setWinLine(result.line);
      setGameOver(true);
      return;
    }

    // 무승부 확인
    if (newBoard.every(c => c !== null)) {
      setWinner('draw');
      setGameOver(true);
      return;
    }

    setIsXNext(false);

    // AI 턴
    setAiThinking(true);
    const aiResult = await getAiMove(newBoard);
    const aiMove = aiResult?.move ?? null;
    const aiCommentText = aiResult?.comment || '';

    if (aiMove !== null && !gameOverRef.current) {
      const afterAiBoard = [...newBoard];
      afterAiBoard[aiMove] = 'O';
      setBoard(afterAiBoard);
      setAiComment(aiCommentText);

      const aiPosition = aiMove + 1;
      addMoveLog('O', aiPosition, aiCommentText);

      // AI 착수 시 로봇 이동 (기본 활성)
      if (autoRobotMove && robotConnected) {
        await moveRobotToPosition(aiPosition);
      }

      // 승자 확인
      const aiResult = calculateWinner(afterAiBoard);
      if (aiResult) {
        setWinner(aiResult.winner);
        setWinLine(aiResult.line);
        setGameOver(true);
      } else if (afterAiBoard.every(c => c !== null)) {
        setWinner('draw');
        setGameOver(true);
      }

      setIsXNext(true);
    }
    setAiThinking(false);
  };

  // 수동으로 로봇을 특정 위치로 이동 (테스트용)
  const handleManualRobotMove = async (position) => {
    await moveRobotToPosition(position);
  };

  // 이동 로그 추가
  const addMoveLog = (player, position, comment = '') => {
    const preset = BOARD_PRESETS[position];
    setMoveLog(prev => [...prev, {
      time: new Date().toLocaleTimeString(),
      player,
      position,
      presetName: preset.name,
      angles: preset.angles,
      comment
    }]);
  };

  // 게임 리셋
  const resetGame = () => {
    setBoard(Array(9).fill(null));
    setIsXNext(true);
    setWinner(null);
    setWinLine(null);
    setGameOver(false);
    setMoveLog([]);
    setLastMovedPosition(null);
    setAiComment('');
    setRobotStatus(robotConnected ? '✅ 로봇 연결됨' : '');
  };

  // 로봇 홈 이동
  const handleRobotHome = async () => {
    if (!robotConnected) return;
    setRobotMoving(true);
    setRobotStatus('🏠 홈으로 이동 중...');
    try {
      const res = await fetch(`${MIROBOT_API}/home`, { method: 'POST' });
      if (res.ok) {
        setRobotStatus('🏠 홈 위치 완료');
      }
    } catch (err) {
      setRobotStatus(`❌ 홈 이동 실패: ${err.message}`);
    }
    setRobotMoving(false);
  };

  // 상태 메시지
  const getStatusMessage = () => {
    if (winner === 'draw') return '🤝 무승부!';
    if (winner) {
      return winner === 'X' ? '🎉 플레이어(X) 승리!' : '🤖 AI(O) 승리!';
    }
    if (aiThinking) return '🤖 AI 생각 중...';
    if (robotMoving) return '🦾 로봇 이동 중...';
    return isXNext ? '👤 플레이어 차례 (X)' : '🤖 AI 차례 (O)';
  };

  return (
    <div className="ttt-robot">
      <h2>🦾 틱택토 로봇</h2>
      <p className="ttt-robot-desc">AI와 대전하면 로봇 팔이 실제로 보드 위치로 이동합니다</p>

      <div className="ttt-robot-layout">
        {/* 왼쪽: 게임 보드 */}
        <div className="ttt-robot-board-section">
          {/* 상태 메시지 */}
          <div className={`ttt-robot-status ${winner ? 'game-over' : ''} ${aiThinking ? 'thinking' : ''}`}>
            {getStatusMessage()}
          </div>

          {/* AI 코멘트 */}
          {aiComment && (
            <div className="ttt-ai-comment">
              <span className="ai-comment-icon">💬</span>
              <span className="ai-comment-text">{aiComment}</span>
            </div>
          )}

          {/* 보드 */}
          <div className="ttt-robot-board">
            {board.map((cell, index) => {
              const isWinCell = winLine?.includes(index);
              const isLastMove = lastMovedPosition === index + 1;
              return (
                <button
                  key={index}
                  className={`ttt-robot-cell 
                    ${cell === 'X' ? 'cell-x' : ''} 
                    ${cell === 'O' ? 'cell-o' : ''} 
                    ${isWinCell ? 'cell-win' : ''} 
                    ${isLastMove ? 'cell-robot-target' : ''}
                    ${!cell && !winner && !aiThinking && !robotMoving ? 'cell-clickable' : ''}
                  `}
                  onClick={() => handlePlayerMove(index)}
                  disabled={!!cell || !!winner || gameOver || aiThinking || robotMoving}
                >
                  <span className="cell-value">{cell}</span>
                  <span className="cell-position">{index + 1}</span>
                </button>
              );
            })}
          </div>

          {/* 게임 컨트롤 */}
          <div className="ttt-robot-game-controls">
            <button className="ttt-robot-btn reset" onClick={resetGame}>
              🔄 새 게임
            </button>
          </div>

          {/* AI 모델 선택 */}
          <div className="ttt-robot-model-section">
            <label>🧠 AI 모델:</label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={aiThinking}
            >
              {(availableModels.length > 0 ? availableModels : ['qwen3-vl:8b-thinking']).map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>

        {/* 오른쪽: 로봇 제어 & 로그 */}
        <div className="ttt-robot-control-section">
          {/* 로봇 연결 */}
          <div className="ttt-robot-connection">
            <h3>🦾 로봇 연결</h3>
            <div className="robot-conn-row">
              <input
                type="text"
                value={robotPort}
                onChange={(e) => setRobotPort(e.target.value)}
                disabled={robotConnected}
                placeholder="COM3"
                className="robot-port-input"
              />
              {!robotConnected ? (
                <button className="ttt-robot-btn connect" onClick={connectRobot} disabled={robotMoving}>
                  연결
                </button>
              ) : (
                <button className="ttt-robot-btn disconnect" onClick={disconnectRobot} disabled={robotMoving}>
                  해제
                </button>
              )}
              <span className={`robot-indicator ${robotConnected ? 'on' : 'off'}`}>
                {robotConnected ? '●' : '○'}
              </span>
            </div>
            {robotStatus && <div className="robot-status-msg">{robotStatus}</div>}

            {/* 로봇 빠른 제어 */}
            {robotConnected && (
              <div className="robot-quick-controls">
                <button className="ttt-robot-btn home" onClick={handleRobotHome} disabled={robotMoving}>
                  🏠 홈
                </button>
                <label className="move-delay-label">
                  이동 대기:
                  <input
                    type="number"
                    value={moveDelay}
                    onChange={(e) => setMoveDelay(parseInt(e.target.value) || 500)}
                    min={200}
                    step={200}
                    className="move-delay-input"
                  />
                  ms
                </label>
              </div>
            )}
          </div>

          {/* 이동 옵션 */}
          <div className="ttt-robot-options">
            <h3>⚙️ 설정</h3>
            <label className="robot-option">
              <input
                type="checkbox"
                checked={autoRobotMove}
                onChange={(e) => setAutoRobotMove(e.target.checked)}
              />
              🤖 AI 착수 시 로봇 이동
            </label>
            <label className="robot-option">
              <input
                type="checkbox"
                checked={playerRobotMove}
                onChange={(e) => setPlayerRobotMove(e.target.checked)}
              />
              👤 플레이어 착수 시 로봇 이동
            </label>

            <div className="ai-param-group">
              <label className="ai-param-label">
                🧠 AI 토큰 수: <strong>{aiNumPredict}</strong>
              </label>
              <input
                type="range"
                min={10}
                max={500}
                step={10}
                value={aiNumPredict}
                onChange={(e) => setAiNumPredict(parseInt(e.target.value))}
                className="ai-param-slider"
              />
              <span className="ai-param-hint">낮을수록 빠름 (10~500)</span>
            </div>

            <div className="ai-param-group">
              <label className="ai-param-label">
                🌡️ AI 온도: <strong>{aiTemperature}</strong>
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={aiTemperature}
                onChange={(e) => setAiTemperature(parseFloat(e.target.value))}
                className="ai-param-slider"
              />
              <span className="ai-param-hint">낮을수록 정확 / 높을수록 창의적</span>
            </div>
          </div>

          {/* 위치 맵 (수동 테스트) */}
          <div className="ttt-robot-posmap">
            <h3>📍 위치 테스트</h3>
            <div className="posmap-grid">
              {[1,2,3,4,5,6,7,8,9].map(pos => (
                <button
                  key={pos}
                  className={`posmap-cell ${lastMovedPosition === pos ? 'active' : ''}`}
                  onClick={() => handleManualRobotMove(pos)}
                  disabled={!robotConnected || robotMoving}
                  title={`위치${pos} (${BOARD_PRESETS[pos].name})\nJ1:${BOARD_PRESETS[pos].angles[1]}° J2:${BOARD_PRESETS[pos].angles[2]}° J3:${BOARD_PRESETS[pos].angles[3]}°`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          {/* 카메라 모니터링 토글 */}
          <div className="ttt-robot-camera-toggle">
            <button
              className={`ttt-robot-btn camera-toggle ${cameraOpen ? 'active' : ''}`}
              onClick={() => setCameraOpen(!cameraOpen)}
            >
              {cameraOpen ? '📷 카메라 닫기' : '📷 카메라 모니터링'}
            </button>
          </div>

          {/* 카메라 모니터링 섹션 */}
          {cameraOpen && (
            <div className="ttt-robot-camera-section">
              <h3>📹 카메라 모니터링</h3>

              {/* 카메라 선택 & 제어 */}
              <div className="camera-controls-row">
                <select
                  value={selectedDevice}
                  onChange={(e) => setSelectedDevice(e.target.value)}
                  disabled={streaming}
                  className="camera-device-select"
                >
                  {devices.length === 0 && <option value="">카메라 없음</option>}
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `카메라 ${i + 1}`}
                    </option>
                  ))}
                </select>
                {!streaming ? (
                  <button className="ttt-robot-btn connect" onClick={startCamera} disabled={!devices.length}>
                    ▶️ 시작
                  </button>
                ) : (
                  <button className="ttt-robot-btn disconnect" onClick={stopCamera}>
                    ⏹ 정지
                  </button>
                )}
              </div>

              {/* 비디오 피드 */}
              <div className="camera-video-wrapper">
                <video ref={videoRef} autoPlay playsInline muted className="camera-video" />
                <canvas ref={canvasRef} style={{ display: 'none' }} />
                {!streaming && <div className="camera-placeholder">카메라를 시작하세요</div>}
              </div>

              {/* 캡처/인식 버튼 */}
              <div className="camera-action-row">
                <button className="ttt-robot-btn" onClick={handleCapture} disabled={!streaming}>
                  📸 캡처
                </button>
                <button
                  className="ttt-robot-btn"
                  onClick={() => recognizeBoard(capturedImage)}
                  disabled={!capturedImage || analyzing}
                >
                  {analyzing ? '인식 중...' : '🔍 보드 인식'}
                </button>
                <button
                  className="ttt-robot-btn connect"
                  onClick={captureAndRecognize}
                  disabled={!streaming || analyzing}
                >
                  {analyzing ? '처리 중...' : '📸+🔍'}
                </button>
              </div>

              {/* 캡처 미리보기 */}
              {capturedImage && (
                <div className="camera-captured-preview">
                  <img src={capturedImage} alt="캡처" className="camera-captured-img" />
                </div>
              )}

              {/* 카메라 옵션 */}
              <div className="camera-options">
                <label className="robot-option">
                  <input
                    type="checkbox"
                    checked={visionBoardSync}
                    onChange={(e) => setVisionBoardSync(e.target.checked)}
                  />
                  🔗 인식 결과를 게임 보드에 반영
                </label>
                <label className="robot-option">
                  <input
                    type="checkbox"
                    checked={autoRecognize}
                    onChange={(e) => setAutoRecognize(e.target.checked && streaming)}
                    disabled={!streaming}
                  />
                  🔄 자동 인식 모드
                </label>
                {autoRecognize && (
                  <>
                    <div className="auto-interval-row">
                      <label>간격:</label>
                      <input
                        type="range"
                        min={5}
                        max={30}
                        value={autoRecognizeInterval}
                        onChange={(e) => setAutoRecognizeInterval(parseInt(e.target.value))}
                      />
                      <span>{autoRecognizeInterval}초</span>
                    </div>
                    <div className="auto-countdown">
                      ⏱️ 다음 인식까지 <span className="countdown-num">{autoCountdown}</span>초
                    </div>
                  </>
                )}
              </div>

              {/* 분석 로그 */}
              {analysisLog && (
                <div className="camera-analysis-log">
                  {analysisLog}
                </div>
              )}
            </div>
          )}

          {/* 이동 로그 */}
          <div className="ttt-robot-log">
            <h3>📜 이동 기록 ({moveLog.length})</h3>
            <div className="move-log-list">
              {moveLog.length === 0 ? (
                <p className="log-empty">아직 기록이 없습니다</p>
              ) : (
                moveLog.map((log, i) => (
                  <div key={i} className={`move-log-item ${log.player === 'X' ? 'log-x' : 'log-o'}`}>
                    <span className="log-turn">{i + 1}</span>
                    <span className={`log-player ${log.player === 'X' ? 'player-x' : 'player-o'}`}>
                      {log.player}
                    </span>
                    <span className="log-pos">위치{log.position} ({log.presetName})</span>
                    <span className="log-time">{log.time}</span>
                    {log.comment && (
                      <div className="log-comment">💬 {log.comment}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 안내 */}
      <div className="ttt-robot-help">
        <details>
          <summary>사용법</summary>
          <ul>
            <li>로봇을 먼저 연결하세요 (COM 포트 입력 → 연결)</li>
            <li>보드의 빈 칸을 클릭하면 X를 놓습니다 (플레이어)</li>
            <li>AI(O)가 자동으로 응수하고, 로봇 팔이 해당 위치로 이동합니다</li>
            <li>위치 1~9는 MirobotControl의 프리셋 1~9과 동일합니다</li>
            <li>📍 위치 테스트에서 수동으로 각 프리셋을 실행할 수 있습니다</li>
            <li>📷 카메라 모니터링: 실시간으로 보드를 촬영하고 AI가 X/O를 인식합니다</li>
            <li>🔗 "인식 결과를 게임 보드에 반영"을 켜면 카메라 인식 결과가 게임에 적용됩니다</li>
            <li>🔄 자동 인식 모드: 일정 간격으로 캡처+인식을 반복합니다</li>
          </ul>
        </details>
      </div>
    </div>
  );
}

export default TicTacToeRobot;
