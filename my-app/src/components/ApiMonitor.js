import { useState, useRef, useEffect } from 'react';
import { useApiLog, LOG_TYPES } from '../contexts/ApiLogContext';
import './ApiMonitor.css';

function ApiMonitor() {
  const { logs, clearLogs } = useApiLog();
  const [isExpanded, setIsExpanded] = useState(true);
  const logContainerRef = useRef(null);

  // 새 로그 시 자동 스크롤
  useEffect(() => {
    if (logContainerRef.current && isExpanded) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, isExpanded]);

  // 로그 아이콘 및 클래스
  const getLogStyle = (type) => {
    switch (type) {
      case LOG_TYPES.REQUEST:
        return { icon: '📤', className: 'log-request' };
      case LOG_TYPES.RESPONSE:
        return { icon: '📥', className: 'log-response' };
      case LOG_TYPES.ERROR:
        return { icon: '❌', className: 'log-error' };
      default:
        return { icon: '📝', className: 'log-info' };
    }
  };

  return (
    <div className={`api-monitor ${isExpanded ? 'expanded' : 'collapsed'}`}>
      {/* 헤더 */}
      <div className="monitor-header">
        <div className="monitor-title">
          <span className="monitor-icon">📟</span>
          <span>API Monitor</span>
          <span className="log-count">({logs.length})</span>
        </div>
        <div className="monitor-controls">
          <button 
            className="control-btn clear-btn" 
            onClick={clearLogs}
            title="로그 지우기"
          >
            Clear
          </button>
          <button 
            className="control-btn toggle-btn" 
            onClick={() => setIsExpanded(!isExpanded)}
            title={isExpanded ? '접기' : '펼치기'}
          >
            {isExpanded ? '▼' : '▲'}
          </button>
        </div>
      </div>

      {/* 로그 영역 */}
      {isExpanded && (
        <div className="monitor-logs" ref={logContainerRef}>
          {logs.length === 0 ? (
            <div className="log-empty">
              API 통신 로그가 여기에 표시됩니다...
            </div>
          ) : (
            logs.map(log => {
              const { icon, className } = getLogStyle(log.type);
              return (
                <div key={log.id} className={`log-entry ${className}`}>
                  <span className="log-timestamp">[{log.timestamp}]</span>
                  <span className="log-icon">{icon}</span>
                  <span className="log-message">{log.message}</span>
                  {log.data && (
                    <pre className="log-data">
                      {typeof log.data === 'string' 
                        ? log.data 
                        : JSON.stringify(log.data, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default ApiMonitor;
