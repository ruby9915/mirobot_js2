import { useState } from 'react';
import './App.css';
import { ApiLogProvider } from './contexts/ApiLogContext';
import OllamaChat from './components/OllamaChat';
import TicTacToe from './components/TicTacToe';
import MirobotControl from './components/MirobotControl';
import WebCamView from './components/WebCamView';
import TicTacToeVision from './components/TicTacToeVision';
import TicTacToeRobot from './components/TicTacToeRobot';
import ApiMonitor from './components/ApiMonitor';

function App() {
  const [activeTab, setActiveTab] = useState('ollama');

  return (
    <ApiLogProvider>
      <div className="App">
        <div className="container">
          {/* 탭 메뉴 */}
          <div className="tab-menu">
            <button 
              className={`tab-btn ${activeTab === 'ollama' ? 'active' : ''}`}
              onClick={() => setActiveTab('ollama')}
            >
              🤖 Ollama Chat
            </button>
            <button 
              className={`tab-btn ${activeTab === 'game' ? 'active' : ''}`}
              onClick={() => setActiveTab('game')}
            >
              🎮 틱택토 게임
            </button>
            <button 
              className={`tab-btn ${activeTab === 'mirobot' ? 'active' : ''}`}
              onClick={() => setActiveTab('mirobot')}
            >
              🦾 로봇 제어
            </button>
            <button 
              className={`tab-btn ${activeTab === 'camera' ? 'active' : ''}`}
              onClick={() => setActiveTab('camera')}
            >
              📷 카메라
            </button>
            <button 
              className={`tab-btn ${activeTab === 'ttt-vision' ? 'active' : ''}`}
              onClick={() => setActiveTab('ttt-vision')}
            >
              🎯 틱택토 비전
            </button>
            <button 
              className={`tab-btn ${activeTab === 'ttt-robot' ? 'active' : ''}`}
              onClick={() => setActiveTab('ttt-robot')}
            >
              🦾 틱택토 로봇
            </button>
          </div>

          {/* 컴포넌트 렌더링 */}
          {activeTab === 'ollama' && <OllamaChat />}
          {activeTab === 'game' && <TicTacToe />}
          {activeTab === 'mirobot' && <MirobotControl />}
          {activeTab === 'camera' && <WebCamView />}
          {activeTab === 'ttt-vision' && <TicTacToeVision />}
          {activeTab === 'ttt-robot' && <TicTacToeRobot />}

          {/* API 모니터링 터미널 */}
          <ApiMonitor />
        </div>
      </div>
    </ApiLogProvider>
  );
}

export default App;
