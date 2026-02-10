import { useState, useEffect, useCallback } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './TicTacToe.css';

function TicTacToe() {
  const [board, setBoard] = useState(Array(9).fill(null));
  const [isXNext, setIsXNext] = useState(true);
  const [winner, setWinner] = useState(null);
  const [gameMode, setGameMode] = useState('pvp'); // 'pvp' or 'ai'
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [gameOver, setGameOver] = useState(false);
  const [selectedModel, setSelectedModel] = useState('qwen3-vl:8b-thinking');
  const [availableModels, setAvailableModels] = useState([]);
  const { addLog } = useApiLog();

  // Ollama 모델 목록 가져오기
  useEffect(() => {
    fetch('http://localhost:11434/api/tags')
      .then(res => res.json())
      .then(data => {
        const models = data.models?.map(m => m.name) || [];
        setAvailableModels(models);
      })
      .catch(() => {});
  }, []);

  // 승자 판단 로직
  const calculateWinner = (squares) => {
    const lines = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8], // 가로
      [0, 3, 6], [1, 4, 7], [2, 5, 8], // 세로
      [0, 4, 8], [2, 4, 6]             // 대각선
    ];

    for (let line of lines) {
      const [a, b, c] = line;
      if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
        return squares[a];
      }
    }
    return null;
  };

  // Ollama API로 AI 수 요청
  const getAiMoveFromOllama = useCallback(async (currentBoard) => {
    const emptySquares = currentBoard.map((val, idx) => val === null ? idx + 1 : null).filter(val => val !== null);
    
    // 보드 상태를 시각적으로 표현
    const visualBoard = currentBoard.map((val, idx) => {
      if (val === 'X') return 'X';
      if (val === 'O') return 'O';
      return (idx + 1).toString();
    });

    const prompt = `Tic-Tac-Toe game. You are O, opponent is X.

Board (numbers are empty, X and O are taken):
 ${visualBoard[0]} | ${visualBoard[1]} | ${visualBoard[2]}
---+---+---
 ${visualBoard[3]} | ${visualBoard[4]} | ${visualBoard[5]}
---+---+---
 ${visualBoard[6]} | ${visualBoard[7]} | ${visualBoard[8]}

ONLY these positions are available: ${emptySquares.join(', ')}
You CANNOT choose X or O positions.

Reply with ONLY ONE number from: ${emptySquares.join(', ')}
Your answer: /no_think`;

    const url = 'http://localhost:11434/api/generate';
    const requestBody = {
      model: selectedModel,
      prompt: prompt,
      stream: false,
      options: {
        num_predict: 60,
        temperature: 0.3,
        top_p: 0.5
      }
    };

    addLog(LOG_TYPES.REQUEST, `POST ${url} (TicTacToe AI - ${selectedModel})`, {
      prompt: `Board state: ${currentBoard.map(v => v || '_').join(',')}`,
      available: emptySquares
    });

    try {
      const startTime = Date.now();
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      const data = await response.json();
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);

      // 응답에서 숫자 추출
      const responseText = data.response || '';
      const numbers = responseText.match(/[1-9]/g);
      let aiMove = null;

      // AI 응답에서 유효한 위치 찾기
      if (numbers) {
        for (const num of numbers) {
          const position = parseInt(num) - 1;
          // 빈 칸인지 확인
          if (currentBoard[position] === null) {
            aiMove = position;
            break;
          }
        }
      }

      // AI 응답이 유효하지 않으면 스마트 폴백 로직
      if (aiMove === null) {
        addLog(LOG_TYPES.ERROR, `AI chose invalid position, using smart fallback`);
        
        // 1. 승리 가능한 수 찾기
        for (let i of emptySquares) {
          const testBoard = [...currentBoard];
          testBoard[i - 1] = 'O';
          if (calculateWinner(testBoard) === 'O') {
            aiMove = i - 1;
            break;
          }
        }
        
        // 2. 상대방 승리 막기
        if (aiMove === null) {
          for (let i of emptySquares) {
            const testBoard = [...currentBoard];
            testBoard[i - 1] = 'X';
            if (calculateWinner(testBoard) === 'X') {
              aiMove = i - 1;
              break;
            }
          }
        }
        
        // 3. 중앙 우선
        if (aiMove === null && currentBoard[4] === null) aiMove = 4;
        
        // 4. 코너 우선
        if (aiMove === null) {
          const corners = [0, 2, 6, 8].filter(i => currentBoard[i] === null);
          if (corners.length > 0) {
            aiMove = corners[Math.floor(Math.random() * corners.length)];
          }
        }
        
        // 5. 아무거나
        if (aiMove === null) {
          aiMove = emptySquares[0] - 1;
        }
        
        addLog(LOG_TYPES.RESPONSE, `Fallback chose position ${aiMove + 1}`, { strategy: 'smart fallback' });
      } else {
        addLog(LOG_TYPES.RESPONSE, `200 OK (${duration}s) - AI chose position ${aiMove + 1}`, {
          raw_response: responseText.substring(0, 50),
          chosen_position: aiMove + 1
        });
      }

      return aiMove;
    } catch (error) {
      addLog(LOG_TYPES.ERROR, `AI request failed: ${error.message}`);
      // 에러 시 폴백: 첫 번째 빈 칸
      return emptySquares[0] - 1;
    }
  }, [addLog]);

  // 타이머 관리
  useEffect(() => {
    if (winner || gameOver || board.every(square => square !== null)) return;

    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          // 시간 초과 - 현재 플레이어 패배
          clearInterval(timer);
          setGameOver(true);
          if (gameMode === 'ai') {
            setWinner(isXNext ? 'O' : 'X'); // X 차례면 O 승리, O 차례면 X 승리
            addLog(LOG_TYPES.ERROR, `Time over! ${isXNext ? 'Player' : 'AI'} loses by timeout`);
          } else {
            setWinner(isXNext ? 'O' : 'X');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isXNext, winner, gameOver, board, gameMode, addLog]);

  // 턴 변경 시 타이머 리셋
  useEffect(() => {
    if (!winner && !gameOver) {
      setTimeLeft(60);
    }
  }, [isXNext, winner, gameOver]);

  // AI 턴 처리
  useEffect(() => {
    if (gameMode === 'ai' && !isXNext && !winner && !gameOver && !isAiThinking && board.some(square => square === null)) {
      setIsAiThinking(true);
      
      getAiMoveFromOllama(board).then(aiMove => {
        if (aiMove !== null && !board[aiMove] && !gameOver) {
          const newBoard = [...board];
          newBoard[aiMove] = 'O';
          setBoard(newBoard);
          setIsXNext(true);

          const gameWinner = calculateWinner(newBoard);
          if (gameWinner) {
            setWinner(gameWinner);
            setGameOver(true);
          }
        }
        setIsAiThinking(false);
      });
    }
  }, [isXNext, board, gameMode, winner, gameOver, isAiThinking, getAiMoveFromOllama]);

  // 칸 클릭 핸들러
  const handleClick = (index) => {
    if (board[index] || winner || gameOver) return;
    
    // AI 모드에서 O 차례(AI 차례)면 클릭 무시
    if (gameMode === 'ai' && !isXNext) return;
    
    // AI가 생각 중이면 클릭 무시
    if (isAiThinking) return;

    const newBoard = [...board];
    newBoard[index] = isXNext ? 'X' : 'O';
    setBoard(newBoard);
    setIsXNext(!isXNext);

    const gameWinner = calculateWinner(newBoard);
    if (gameWinner) {
      setWinner(gameWinner);
      setGameOver(true);
    }
  };

  // 게임 리셋
  const resetGame = () => {
    setBoard(Array(9).fill(null));
    setIsXNext(true);
    setWinner(null);
    setGameOver(false);
    setTimeLeft(60);
  };

  // 게임 모드 변경
  const handleModeChange = (mode) => {
    setGameMode(mode);
    resetGame();
  };

  // 무승부 확인
  const isDraw = !winner && board.every(square => square !== null);

  // 상태 메시지
  const getStatus = () => {
    if (winner) {
      if (gameMode === 'ai') {
        return winner === 'X' ? '🎉 플레이어 승리!' : '🤖 AI 승리!';
      }
      return `🎉 승자: ${winner}`;
    }
    if (isDraw) return '🤝 무승부!';
    
    if (gameMode === 'ai') {
      return isXNext ? '👤 플레이어 차례 (X)' : (isAiThinking ? `🤖 ${selectedModel} 생각 중...` : '🤖 AI 차례');
    }
    return `다음 차례: ${isXNext ? 'X' : 'O'}`;
  };

  return (
    <div className="tictactoe">
      <h2>🎮 틱택토 게임</h2>
      
      {/* 게임 모드 선택 */}
      <div className="mode-selector">
        <label className={`mode-option ${gameMode === 'pvp' ? 'active' : ''}`}>
          <input
            type="radio"
            name="gameMode"
            value="pvp"
            checked={gameMode === 'pvp'}
            onChange={() => handleModeChange('pvp')}
          />
          <span>👥 2인 대전</span>
        </label>
        <label className={`mode-option ${gameMode === 'ai' ? 'active' : ''}`}>
          <input
            type="radio"
            name="gameMode"
            value="ai"
            checked={gameMode === 'ai'}
            onChange={() => handleModeChange('ai')}
          />
          <span>🤖 AI 대전</span>
        </label>
      </div>

      {/* AI 모델 선택 */}
      {gameMode === 'ai' && (
        <div className="ai-model-selector">
          <span className="ai-model-label">🧠 AI 모델:</span>
          <div className="ai-model-buttons">
            {(availableModels.length > 0 ? availableModels : ['qwen3-vl:8b-thinking', 'llava:13b']).map((model) => (
              <button
                key={model}
                className={`ai-model-btn ${selectedModel === model ? 'active' : ''}`}
                onClick={() => setSelectedModel(model)}
                disabled={isAiThinking}
              >
                {model}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 타이머 표시 */}
      <div className={`timer ${timeLeft <= 10 ? 'warning' : ''}`}>
        <span className="timer-icon">⏱️</span>
        <span className="timer-text">남은 시간: {timeLeft}초</span>
      </div>
      
      <div className="status">{getStatus()}</div>
      
      <div className="board">
        {board.map((value, index) => (
          <button
            key={index}
            className={`square ${value ? 'filled' : ''} ${value === 'X' ? 'x' : value === 'O' ? 'o' : ''}`}
            onClick={() => handleClick(index)}
            disabled={!!winner || !!value || (gameMode === 'ai' && !isXNext)}
          >
            {value}
          </button>
        ))}
      </div>

      <button className="reset-btn" onClick={resetGame}>
        🔄 새 게임
      </button>

      <div className="instructions">
        <h3>게임 규칙</h3>
        <ul>
          {gameMode === 'pvp' ? (
            <>
              <li>X와 O가 번갈아가며 플레이합니다</li>
              <li>가로, 세로, 대각선으로 3개를 먼저 놓으면 승리!</li>
              <li>모든 칸이 채워지면 무승부입니다</li>
            </>
          ) : (
            <>
              <li>플레이어(X) vs <strong>Ollama AI</strong>(O) 대결입니다</li>
              <li>가로, 세로, 대각선으로 3개를 먼저 놓으면 승리!</li>
              <li>AI 응답은 하단 모니터에서 확인할 수 있습니다</li>
            </>
          )}
        </ul>
      </div>
    </div>
  );
}

export default TicTacToe;
