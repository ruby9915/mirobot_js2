import { useState, useCallback, useEffect, useRef } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './MirobotControl.css';

// 기본 API 서버 주소 (백엔드 서버 필요)
const API_BASE_URL = 'http://localhost:3001/api/mirobot';

function MirobotControl() {
  const [connected, setConnected] = useState(false);
  const [port, setPort] = useState('COM3');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedJoint, setSelectedJoint] = useState(1);
  const { addLog } = useApiLog();
  
  // 6개 관절의 각도 상태 (X, Y, Z, A, B, C)
  const [jointAngles, setJointAngles] = useState({
    1: 0, // X
    2: 0, // Y
    3: 0, // Z
    4: 0, // A
    5: 0, // B
    6: 0, // C
  });

  // 12개 위치 프리셋 (코드에 영구 저장)
  const DEFAULT_PRESETS = {
    1:  { name: "위치1",  angles: { 1: -10, 2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
    2:  { name: "위치2",  angles: { 1: 0,   2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
    3:  { name: "위치3",  angles: { 1: 8,   2: 38, 3: 5,   4: 0, 5: -35, 6: 10 } },
    4:  { name: "위치4",  angles: { 1: -7,  2: 50, 3: -10, 4: 0, 5: -35, 6: 0  } },
    5:  { name: "위치5",  angles: { 1: 0,   2: 55, 3: -20, 4: 0, 5: -30, 6: 10 } },
    6:  { name: "위치6",  angles: { 1: 7,   2: 60, 3: -25, 4: 0, 5: -25, 6: 0  } },
    7:  { name: "위치7",  angles: { 1: -7,  2: 70, 3: -42, 4: 0, 5: -30, 6: 0  } },
    8:  { name: "위치8",  angles: { 1: 0,   2: 70, 3: -41, 4: 0, 5: -30, 6: 0  } },
    9:  { name: "위치9",  angles: { 1: 7,   2: 70, 3: -42, 4: 0, 5: -30, 6: 0  } },
    10: { name: "위치10", angles: null },
    11: { name: "위치11", angles: null },
    12: { name: "위치12", angles: { 1: 0,   2: 0,  3: 0,   4: 0, 5: 0,   6: 0  } },
  };

  const [presets, setPresets] = useState(() => {
    const saved = localStorage.getItem('mirobot-presets');
    if (saved) return JSON.parse(saved);
    return { ...DEFAULT_PRESETS };
  });
  const [selectedPreset, setSelectedPreset] = useState(1);
  const [editingPresetName, setEditingPresetName] = useState(null);
  const [sequenceRunning, setSequenceRunning] = useState(false);
  const [sequenceDelay, setSequenceDelay] = useState(1500);
  const sequenceStopRef = useRef(false);

  // 프리셋을 localStorage에 자동 저장
  useEffect(() => {
    localStorage.setItem('mirobot-presets', JSON.stringify(presets));
  }, [presets]);

  // 현재 각도를 프리셋에 저장
  const savePreset = (presetNum) => {
    setPresets(prev => ({
      ...prev,
      [presetNum]: {
        ...prev[presetNum],
        angles: { ...jointAngles }
      }
    }));
    setStatus(`✅ 현재 각도를 [${presets[presetNum].name}]에 저장`);
  };

  // 프리셋 이름 변경
  const renamePreset = (presetNum, newName) => {
    setPresets(prev => ({
      ...prev,
      [presetNum]: { ...prev[presetNum], name: newName }
    }));
  };

  // 프리셋 삭제 (초기화)
  const clearPreset = (presetNum) => {
    setPresets(prev => ({
      ...prev,
      [presetNum]: { name: `위치${presetNum}`, angles: null }
    }));
    setStatus(`🗑️ [위치${presetNum}] 초기화됨`);
  };

  // 프리셋으로 이동
  const moveToPreset = async (presetNum) => {
    const preset = presets[presetNum];
    if (!preset.angles) {
      setStatus(`⚠️ [${preset.name}]에 저장된 각도가 없습니다`);
      return;
    }
    setLoading(true);
    setStatus(`🚀 [${preset.name}]으로 이동 중...`);

    const result = await apiCall('/move-all', 'POST', { angles: preset.angles });

    if (result.success) {
      setJointAngles({ ...preset.angles });
      setStatus(`✅ [${preset.name}] 이동 완료`);
    } else {
      setStatus(`❌ 이동 실패: ${result.error}`);
    }
    setLoading(false);
  };

  // 순차 실행 (1번부터 12번까지 저장된 것만)
  const runSequence = async () => {
    sequenceStopRef.current = false;
    setSequenceRunning(true);

    const saved = Object.entries(presets)
      .filter(([_, p]) => p.angles !== null)
      .sort(([a], [b]) => parseInt(a) - parseInt(b));

    if (saved.length === 0) {
      setStatus('⚠️ 저장된 프리셋이 없습니다');
      setSequenceRunning(false);
      return;
    }

    for (const [num, preset] of saved) {
      if (sequenceStopRef.current) {
        setStatus('⏹️ 순차 실행 중지됨');
        break;
      }
      setSelectedPreset(parseInt(num));
      setStatus(`▶️ 순차 실행: [${preset.name}] (${num}번)`);

      const result = await apiCall('/move-all', 'POST', { angles: preset.angles });
      if (result.success) {
        setJointAngles({ ...preset.angles });
      }

      // 다음 동작까지 대기
      await new Promise(resolve => setTimeout(resolve, sequenceDelay));
    }

    if (!sequenceStopRef.current) {
      setStatus('✅ 순차 실행 완료');
    }
    setSequenceRunning(false);
  };

  // 순차 실행 중지
  const stopSequence = () => {
    sequenceStopRef.current = true;
  };

  // 프리셋 JSON 내보내기
  const exportPresets = () => {
    const data = JSON.stringify(presets, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mirobot-presets.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatus('📥 프리셋 내보내기 완료');
  };

  // 프리셋 JSON 가져오기
  const importPresets = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        setPresets(data);
        setStatus('📤 프리셋 가져오기 완료');
      } catch {
        setStatus('❌ 잘못된 파일 형식');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // 관절 이름 매핑
  const jointNames = {
    1: 'X (관절1)',
    2: 'Y (관절2)',
    3: 'Z (관절3)',
    4: 'A (관절4)',
    5: 'B (관절5)',
    6: 'C (관절6)',
  };

  // 관절별 각도 범위 (Mirobot 기준)
  const jointLimits = {
    1: { min: -110, max: 160 },
    2: { min: -35, max: 70 },
    3: { min: -110, max: 30 },
    4: { min: -180, max: 180 },
    5: { min: -180, max: 180 },
    6: { min: -180, max: 180 },
  };

  // API 호출 헬퍼 함수
  const apiCall = async (endpoint, method = 'GET', body = null) => {
    const url = `${API_BASE_URL}${endpoint}`;
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (body) {
      options.body = JSON.stringify(body);
    }

    addLog(LOG_TYPES.REQUEST, `${method} ${url}`, body);

    try {
      const startTime = Date.now();
      const response = await fetch(url, options);
      const data = await response.json();
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);

      if (response.ok) {
        addLog(LOG_TYPES.RESPONSE, `${response.status} OK (${duration}s)`, data);
        return { success: true, data };
      } else {
        addLog(LOG_TYPES.ERROR, `${response.status} Error`, data);
        return { success: false, error: data.message || 'Request failed' };
      }
    } catch (error) {
      addLog(LOG_TYPES.ERROR, `Connection failed: ${error.message}`);
      return { success: false, error: error.message };
    }
  };

  // 로봇 연결
  const handleConnect = async () => {
    setLoading(true);
    setStatus('연결 중...');

    const result = await apiCall('/connect', 'POST', { port, baudRate: 115200 });
    
    if (result.success) {
      setConnected(true);
      setStatus(`${port}에 연결됨`);
    } else {
      setStatus(`연결 실패: ${result.error}`);
    }
    setLoading(false);
  };

  // 로봇 연결 해제
  const handleDisconnect = async () => {
    setLoading(true);
    const result = await apiCall('/disconnect', 'POST');
    
    if (result.success) {
      setConnected(false);
      setStatus('연결 해제됨');
    } else {
      setStatus(`연결 해제 실패: ${result.error}`);
    }
    setLoading(false);
  };

  // 홈으로 이동
  const handleGoHome = async () => {
    setLoading(true);
    setStatus('홈으로 이동 중...');
    
    const result = await apiCall('/home', 'POST');
    
    if (result.success) {
      setJointAngles({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 });
      setStatus('홈 위치 완료');
    } else {
      setStatus(`홈 이동 실패: ${result.error}`);
    }
    setLoading(false);
  };

  // 원점으로 이동
  const handleGoZero = async () => {
    setLoading(true);
    setStatus('원점으로 이동 중...');
    
    const result = await apiCall('/zero', 'POST');
    
    if (result.success) {
      setJointAngles({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 });
      setStatus('원점 이동 완료');
    } else {
      setStatus(`원점 이동 실패: ${result.error}`);
    }
    setLoading(false);
  };

  // 단일 관절 각도 변경
  const handleJointMove = useCallback(async (jointNum, angle) => {
    const result = await apiCall('/move-joint', 'POST', { joint: jointNum, angle });
    
    if (result.success) {
      setJointAngles(prev => ({ ...prev, [jointNum]: angle }));
      setStatus(`관절${jointNum} → ${angle}°`);
    } else {
      setStatus(`이동 실패: ${result.error}`);
    }
  }, []);

  // 슬라이더 변경 핸들러
  const handleSliderChange = (jointNum, value) => {
    const angle = parseFloat(value);
    setJointAngles(prev => ({ ...prev, [jointNum]: angle }));
  };

  // 슬라이더 릴리즈 시 실제 이동
  const handleSliderRelease = (jointNum) => {
    if (connected) {
      handleJointMove(jointNum, jointAngles[jointNum]);
    }
  };

  // 버튼으로 각도 조절 (+/- 5도)
  const handleAngleStep = async (jointNum, step) => {
    const limits = jointLimits[jointNum];
    const newAngle = Math.max(limits.min, Math.min(limits.max, jointAngles[jointNum] + step));
    
    setJointAngles(prev => ({ ...prev, [jointNum]: newAngle }));
    
    if (connected) {
      await handleJointMove(jointNum, newAngle);
    }
  };

  // 키보드 제어 활성화 상태
  const [keyboardEnabled, setKeyboardEnabled] = useState(true);
  const controlRef = useRef(null);
  const jointAnglesRef = useRef(jointAngles);
  const selectedJointRef = useRef(selectedJoint);
  const connectedRef = useRef(connected);

  // ref 동기화
  useEffect(() => { jointAnglesRef.current = jointAngles; }, [jointAngles]);
  useEffect(() => { selectedJointRef.current = selectedJoint; }, [selectedJoint]);
  useEffect(() => { connectedRef.current = connected; }, [connected]);

  // 키보드 이벤트 핸들러
  useEffect(() => {
    if (!keyboardEnabled) return;

    const handleKeyDown = async (e) => {
      const key = e.key.toLowerCase();
      const joint = selectedJointRef.current;
      const angles = jointAnglesRef.current;
      const limits = jointLimits[joint];

      // A: 각도 감소, D: 각도 증가
      if (key === 'a' || key === 'd') {
        // input/textarea에 포커스가 있으면 무시
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();

        const step = key === 'a' ? -5 : 5;
        const newAngle = Math.max(limits.min, Math.min(limits.max, angles[joint] + step));

        setJointAngles(prev => ({ ...prev, [joint]: newAngle }));
        setStatus(`[키보드] 관절${joint} → ${newAngle}°`);

        if (connectedRef.current) {
          await apiCall('/move-joint', 'POST', { joint, angle: newAngle });
        }
      }

      // 1~6: 관절 선택
      if (key >= '1' && key <= '6') {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        setSelectedJoint(parseInt(key));
      }

      // H: 홈, 0: 원점
      if (key === 'h' && e.target.tagName !== 'INPUT') {
        e.preventDefault();
        handleGoHome();
      }
      if (key === '0' && e.target.tagName !== 'INPUT') {
        e.preventDefault();
        handleGoZero();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keyboardEnabled]);

  // 전체 관절 동시 이동
  const handleMoveAll = async () => {
    setLoading(true);
    setStatus('모든 관절 이동 중...');
    
    const result = await apiCall('/move-all', 'POST', { angles: jointAngles });
    
    if (result.success) {
      setStatus('이동 완료');
    } else {
      setStatus(`이동 실패: ${result.error}`);
    }
    setLoading(false);
  };

  return (
    <div className="mirobot-control">
      <h1>🤖 Mirobot 각도 제어</h1>

      {/* 연결 섹션 */}
      <div className="connection-section">
        <div className="port-input">
          <label>포트:</label>
          <input
            type="text"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            disabled={connected}
            placeholder="COM3"
          />
        </div>
        <div className="connection-buttons">
          {!connected ? (
            <button 
              onClick={handleConnect} 
              disabled={loading}
              className="connect-btn"
            >
              연결
            </button>
          ) : (
            <button 
              onClick={handleDisconnect} 
              disabled={loading}
              className="disconnect-btn"
            >
              연결 해제
            </button>
          )}
        </div>
        <div className={`connection-status ${connected ? 'connected' : 'disconnected'}`}>
          {connected ? '● 연결됨' : '○ 연결 안됨'}
        </div>
      </div>

      {/* 상태 표시 */}
      {status && <div className="status-message">{status}</div>}

      {/* 키보드 제어 안내 */}
      <div className="keyboard-control">
        <div className="keyboard-toggle">
          <label>
            <input
              type="checkbox"
              checked={keyboardEnabled}
              onChange={(e) => setKeyboardEnabled(e.target.checked)}
            />
            ⌨️ 키보드 제어
          </label>
        </div>
        {keyboardEnabled && (
          <div className="keyboard-hints">
            <span className="key-hint"><kbd>A</kbd> 각도 -5°</span>
            <span className="key-hint"><kbd>D</kbd> 각도 +5°</span>
            <span className="key-hint"><kbd>1</kbd>~<kbd>6</kbd> 관절 선택</span>
            <span className="key-hint"><kbd>H</kbd> 홈</span>
            <span className="key-hint"><kbd>0</kbd> 원점</span>
          </div>
        )}
      </div>

      {/* 빠른 제어 버튼 */}
      <div className="quick-controls">
        <button onClick={handleGoHome} disabled={!connected || loading} className="control-btn home">
          🏠 홈
        </button>
        <button onClick={handleGoZero} disabled={!connected || loading} className="control-btn zero">
          🎯 원점
        </button>
        <button onClick={handleMoveAll} disabled={!connected || loading} className="control-btn move-all">
          ▶️ 전체 이동
        </button>
      </div>

      {/* 관절 선택 탭 */}
      <div className="joint-tabs">
        {Object.keys(jointNames).map((joint) => (
          <button
            key={joint}
            className={`joint-tab ${selectedJoint === parseInt(joint) ? 'active' : ''}`}
            onClick={() => setSelectedJoint(parseInt(joint))}
          >
            관절{joint}
          </button>
        ))}
      </div>

      {/* 선택된 관절 상세 컨트롤 */}
      <div className="selected-joint-control">
        <h3>{jointNames[selectedJoint]}</h3>
        <div className="angle-display">
          <span className="angle-value">{jointAngles[selectedJoint].toFixed(1)}°</span>
        </div>
        <div className="slider-control">
          <button 
            className="step-btn minus"
            onClick={() => handleAngleStep(selectedJoint, -5)}
            disabled={!connected || loading}
          >
            -5°
          </button>
          <input
            type="range"
            min={jointLimits[selectedJoint].min}
            max={jointLimits[selectedJoint].max}
            value={jointAngles[selectedJoint]}
            onChange={(e) => handleSliderChange(selectedJoint, e.target.value)}
            onMouseUp={() => handleSliderRelease(selectedJoint)}
            onTouchEnd={() => handleSliderRelease(selectedJoint)}
            className="angle-slider"
          />
          <button 
            className="step-btn plus"
            onClick={() => handleAngleStep(selectedJoint, 5)}
            disabled={!connected || loading}
          >
            +5°
          </button>
        </div>
        <div className="limit-labels">
          <span>{jointLimits[selectedJoint].min}°</span>
          <span>{jointLimits[selectedJoint].max}°</span>
        </div>
      </div>

      {/* 전체 관절 각도 요약 */}
      <div className="all-joints-summary">
        <h3>전체 관절 상태</h3>
        <div className="joints-grid">
          {Object.keys(jointAngles).map((joint) => (
            <div 
              key={joint} 
              className={`joint-card ${selectedJoint === parseInt(joint) ? 'selected' : ''}`}
              onClick={() => setSelectedJoint(parseInt(joint))}
            >
              <div className="joint-name">관절{joint}</div>
              <div className="joint-angle">{jointAngles[joint].toFixed(1)}°</div>
              <div className="joint-bar-container">
                <div 
                  className="joint-bar"
                  style={{
                    width: `${((jointAngles[joint] - jointLimits[joint].min) / 
                      (jointLimits[joint].max - jointLimits[joint].min)) * 100}%`
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ===== 프리셋 위치 관리 ===== */}
      <div className="preset-section">
        <h3>📍 위치 프리셋 (1~12)</h3>

        {/* 프리셋 버튼 그리드 */}
        <div className="preset-grid">
          {Object.entries(presets).map(([num, preset]) => (
            <button
              key={num}
              className={`preset-btn ${preset.angles ? 'saved' : 'empty'} ${selectedPreset === parseInt(num) ? 'selected' : ''}`}
              onClick={() => {
                setSelectedPreset(parseInt(num));
                if (preset.angles && connected) moveToPreset(parseInt(num));
              }}
              disabled={loading || sequenceRunning}
              title={preset.angles 
                ? `${preset.name}: J1=${preset.angles[1]}° J2=${preset.angles[2]}° J3=${preset.angles[3]}° J4=${preset.angles[4]}° J5=${preset.angles[5]}° J6=${preset.angles[6]}°`
                : '비어있음'
              }
            >
              <span className="preset-num">{num}</span>
              <span className="preset-name">{preset.name}</span>
              {preset.angles && <span className="preset-dot">●</span>}
            </button>
          ))}
        </div>

        {/* 선택된 프리셋 상세 */}
        <div className="preset-detail">
          <div className="preset-detail-header">
            <span className="preset-detail-num">#{selectedPreset}</span>
            {editingPresetName === selectedPreset ? (
              <input
                type="text"
                className="preset-name-input"
                value={presets[selectedPreset].name}
                onChange={(e) => renamePreset(selectedPreset, e.target.value)}
                onBlur={() => setEditingPresetName(null)}
                onKeyDown={(e) => e.key === 'Enter' && setEditingPresetName(null)}
                autoFocus
              />
            ) : (
              <span 
                className="preset-detail-name"
                onClick={() => setEditingPresetName(selectedPreset)}
                title="클릭하여 이름 변경"
              >
                {presets[selectedPreset].name} ✏️
              </span>
            )}
          </div>

          {/* 저장된 각도 표시 */}
          {presets[selectedPreset].angles ? (
            <div className="preset-angles">
              {Object.entries(presets[selectedPreset].angles).map(([j, a]) => (
                <span key={j} className="preset-angle-chip">J{j}: {a}°</span>
              ))}
            </div>
          ) : (
            <p className="preset-empty-msg">아직 저장된 각도가 없습니다</p>
          )}

          {/* 프리셋 액션 버튼 */}
          <div className="preset-actions">
            <button
              onClick={() => savePreset(selectedPreset)}
              className="preset-action-btn save"
              disabled={loading}
            >
              💾 현재 각도 저장
            </button>
            <button
              onClick={() => moveToPreset(selectedPreset)}
              className="preset-action-btn go"
              disabled={!connected || loading || !presets[selectedPreset].angles}
            >
              🚀 이동
            </button>
            <button
              onClick={() => clearPreset(selectedPreset)}
              className="preset-action-btn clear"
              disabled={loading || !presets[selectedPreset].angles}
            >
              🗑️ 초기화
            </button>
          </div>
        </div>

        {/* 순차 실행 */}
        <div className="sequence-section">
          <div className="sequence-controls">
            {!sequenceRunning ? (
              <button
                onClick={runSequence}
                className="preset-action-btn sequence"
                disabled={!connected || loading}
              >
                ▶️ 순차 실행
              </button>
            ) : (
              <button
                onClick={stopSequence}
                className="preset-action-btn stop"
              >
                ⏹️ 중지
              </button>
            )}
            <label className="delay-label">
              딜레이:
              <input
                type="number"
                value={sequenceDelay}
                onChange={(e) => setSequenceDelay(parseInt(e.target.value) || 1000)}
                className="delay-input"
                min={500}
                step={500}
              />
              ms
            </label>
          </div>
          <div className="preset-io">
            <button onClick={exportPresets} className="preset-io-btn">📥 내보내기</button>
            <label className="preset-io-btn import-label">
              📤 가져오기
              <input type="file" accept=".json" onChange={importPresets} hidden />
            </label>
          </div>
        </div>
      </div>

      {/* 직접 입력 */}
      <div className="direct-input-section">
        <h3>직접 입력</h3>
        <div className="direct-inputs">
          {Object.keys(jointAngles).map((joint) => (
            <div key={joint} className="direct-input-item">
              <label>J{joint}:</label>
              <input
                type="number"
                value={jointAngles[joint]}
                min={jointLimits[joint].min}
                max={jointLimits[joint].max}
                onChange={(e) => handleSliderChange(joint, e.target.value)}
                disabled={!connected}
              />
              <span>°</span>
            </div>
          ))}
        </div>
      </div>

      {/* 사용법 안내 */}
      <div className="help-section">
        <details>
          <summary>사용법 안내</summary>
          <ul>
            <li>포트를 입력하고 <strong>연결</strong> 버튼을 클릭하세요.</li>
            <li><strong>홈</strong>: 로봇을 홈 위치로 이동합니다.</li>
            <li><strong>원점</strong>: 모든 관절을 0도로 이동합니다.</li>
            <li>슬라이더나 A/D 키로 원하는 위치로 로봇을 이동합니다.</li>
            <li><strong>💾 현재 각도 저장</strong>: 현재 관절 각도를 선택한 프리셋 번호에 저장합니다.</li>
            <li>프리셋 버튼 클릭 시 저장된 각도로 로봇이 이동합니다.</li>
            <li><strong>▶️ 순차 실행</strong>: 저장된 프리셋을 1번부터 순서대로 실행합니다.</li>
            <li><strong>📥 내보내기/📤 가져오기</strong>: 프리셋을 JSON 파일로 백업/복원합니다.</li>
          </ul>
        </details>
      </div>
    </div>
  );
}

export default MirobotControl;
