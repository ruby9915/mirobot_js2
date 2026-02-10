import { useState } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './OllamaChat.css';

function OllamaChat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [selectedModel, setSelectedModel] = useState('qwen3-vl:8b-thinking');
  const [availableModels, setAvailableModels] = useState([]);
  const [thinking, setThinking] = useState('');
  const [streaming, setStreaming] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const { addLog } = useApiLog();

  // Ollama API 연결 테스트
  const testConnection = async () => {
    const url = 'http://localhost:11434/api/tags';
    addLog(LOG_TYPES.REQUEST, `GET ${url}`);

    try {
      // ✅ API 연결 코드 1: Ollama 서버 상태 확인 및 모델 목록 조회
      // GET 요청으로 http://localhost:11434/api/tags 엔드포인트 호출
      const startTime = Date.now();
      const response = await fetch(url);
      const data = await response.json();
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);

      addLog(LOG_TYPES.RESPONSE, `200 OK (${duration}s)`, data);
      const models = data.models?.map(m => m.name) || [];
      setAvailableModels(models);
      setStatus(`연결 성공! 사용 가능한 모델: ${models.join(', ') || '없음'}`);
    } catch (error) {
      addLog(LOG_TYPES.ERROR, `Connection failed: ${error.message}`);
      setStatus(`연결 실패: ${error.message}`);
    }
  };

  // 메시지 전송 (스트리밍)
  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);
    setThinking('');
    setStreaming('');
    setIsThinking(false);

    const url = 'http://localhost:11434/api/generate';
    const requestBody = {
      model: selectedModel,
      prompt: input,
      stream: true,
      options: {
        num_predict: 6144,
        temperature: 0.7
      }
    };

    addLog(LOG_TYPES.REQUEST, `POST ${url} (stream)`, requestBody);

    try {
      const startTime = Date.now();
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullResponse = '';
      let thinkBuffer = '';
      let inThink = false;
      let tokenCount = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.trim());

        for (const line of lines) {
          try {
            const json = JSON.parse(line);
            if (json.response) {
              const token = json.response;
              fullResponse += token;
              tokenCount++;

              // <think> 태그 처리
              if (token.includes('<think>')) {
                inThink = true;
                setIsThinking(true);
                const after = token.split('<think>')[1] || '';
                thinkBuffer += after;
                setThinking(prev => prev + after);
                addLog(LOG_TYPES.RESPONSE, '🧠 AI 사고 시작...');
                continue;
              }
              if (token.includes('</think>')) {
                inThink = false;
                setIsThinking(false);
                const before = token.split('</think>')[0] || '';
                thinkBuffer += before;
                setThinking(prev => prev + before);
                addLog(LOG_TYPES.RESPONSE, `🧠 사고 완료 (${thinkBuffer.length}자)`, thinkBuffer.substring(0, 200) + (thinkBuffer.length > 200 ? '...' : ''));
                const after = token.split('</think>')[1] || '';
                if (after) setStreaming(prev => prev + after);
                continue;
              }

              if (inThink) {
                thinkBuffer += token;
                setThinking(prev => prev + token);
                // 사고 과정을 API 모니터에 실시간 출력 (10토큰마다)
                if (tokenCount % 10 === 0) {
                  addLog(LOG_TYPES.RESPONSE, `💭 사고 중... (${thinkBuffer.length}자)`, thinkBuffer.slice(-100));
                }
              } else {
                setStreaming(prev => prev + token);
              }
            }

            if (json.done) {
              const duration = ((Date.now() - startTime) / 1000).toFixed(2);
              addLog(LOG_TYPES.RESPONSE, `✅ 완료 (${duration}s, ${tokenCount}토큰)`);
              setStatus(`응답 완료 (${duration}s)`);
            }
          } catch (e) {
            // JSON 파싱 실패 무시
          }
        }
      }

      // 사고 부분 제거 후 최종 응답만 추출
      let cleanResponse = fullResponse
        .replace(/<think>[\s\S]*?<\/think>/g, '')
        .trim();

      const aiMessage = { 
        role: 'assistant', 
        content: cleanResponse,
        thinking: thinkBuffer || null
      };
      setMessages(prev => [...prev, aiMessage]);

    } catch (error) {
      addLog(LOG_TYPES.ERROR, `Request failed: ${error.message}`);
      setStatus(`오류: ${error.message}`);
      setMessages(prev => [...prev, { 
        role: 'error', 
        content: `오류가 발생했습니다: ${error.message}` 
      }]);
    } finally {
      setLoading(false);
      setThinking('');
      setStreaming('');
      setIsThinking(false);
    }
  };

  return (
    <div className="ollama-chat">
      <h1>🤖 Ollama API 테스트</h1>
      
      {/* 연결 테스트 */}
      <div className="test-section">
        <button onClick={testConnection} className="test-btn">
          연결 테스트
        </button>
        {status && <p className="status">{status}</p>}
      </div>

      {/* 모델 선택 */}
      <div className="model-selector">
        <span className="model-label">🧠 모델:</span>
        <div className="model-buttons">
          {(availableModels.length > 0 ? availableModels : ['qwen3-vl:8b-thinking', 'llava:13b']).map((model) => (
            <button
              key={model}
              className={`model-btn ${selectedModel === model ? 'active' : ''}`}
              onClick={() => setSelectedModel(model)}
            >
              {model}
            </button>
          ))}
        </div>
      </div>

      {/* 채팅 영역 */}
      <div className="chat-container">
        <div className="messages">
          {messages.map((msg, idx) => (
            <div key={idx} className={`message ${msg.role}`}>
              <strong>{msg.role === 'user' ? '👤 You' : '🤖 AI'}:</strong>
              {msg.thinking && (
                <details className="thinking-block">
                  <summary>🧠 사고 과정 보기</summary>
                  <pre>{msg.thinking}</pre>
                </details>
              )}
              <p>{msg.content}</p>
            </div>
          ))}
          {loading && (
            <div className="message streaming-area">
              {isThinking && thinking && (
                <div className="thinking-live">
                  <div className="thinking-header">🧠 AI 사고 중...<span className="thinking-dot"></span></div>
                  <pre className="thinking-content">{thinking}</pre>
                </div>
              )}
              {streaming && (
                <div className="streaming-response">
                  <strong>🤖 AI:</strong>
                  <p>{streaming}</p>
                </div>
              )}
              {!thinking && !streaming && (
                <div className="message loading">AI가 응답 준비 중...</div>
              )}
            </div>
          )}
        </div>

        {/* 입력 영역 */}
        <div className="input-container">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !loading && sendMessage()}
            placeholder="메시지를 입력하세요..."
            disabled={loading}
          />
          <button 
            onClick={sendMessage} 
            disabled={loading || !input.trim()}
            className="send-btn"
          >
            전송
          </button>
        </div>
      </div>
    </div>
  );
}

export default OllamaChat;
