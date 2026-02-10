import { createContext, useContext, useState, useCallback } from 'react';

// Context 생성
const ApiLogContext = createContext();

// 로그 타입
export const LOG_TYPES = {
  REQUEST: 'request',
  RESPONSE: 'response',
  ERROR: 'error'
};

// Provider 컴포넌트
export function ApiLogProvider({ children }) {
  const [logs, setLogs] = useState([]);

  // 로그 추가
  const addLog = useCallback((type, message, data = null) => {
    const timestamp = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });

    const newLog = {
      id: Date.now(),
      timestamp,
      type,
      message,
      data
    };

    setLogs(prev => [...prev, newLog]);
  }, []);

  // 로그 지우기
  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return (
    <ApiLogContext.Provider value={{ logs, addLog, clearLogs }}>
      {children}
    </ApiLogContext.Provider>
  );
}

// Custom Hook
export function useApiLog() {
  const context = useContext(ApiLogContext);
  if (!context) {
    throw new Error('useApiLog must be used within ApiLogProvider');
  }
  return context;
}

export default ApiLogContext;
