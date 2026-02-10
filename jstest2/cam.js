/**
 * USB 웹캠 캡처 및 Ollama 비전 분석 모듈
 * 브라우저에서 캡처한 이미지를 받아 Ollama Vision 모델로 분석합니다.
 * 
 * 기존 PixyCam(시리얼) 대신 USB2.0 PC CAMERA(UVC 웹캠)를 지원합니다.
 * - 프론트엔드: 브라우저 getUserMedia()로 웹캠 영상 표시 + 캡처
 * - 백엔드: 캡처 이미지를 Ollama Vision 모델로 분석
 */

const OLLAMA_URL = 'http://localhost:11434';

class WebCamAnalyzer {
  constructor(ollamaUrl = OLLAMA_URL, model = 'qwen3-vl:8b-thinking') {
    this.ollamaUrl = ollamaUrl;
    this.model = model;
  }

  /**
   * Base64 이미지를 Ollama Vision 모델로 분석
   * @param {string} base64Image - Base64 인코딩된 이미지 (data:image/... prefix 포함 가능)
   * @param {string} prompt - 분석 요청 프롬프트
   * @returns {Promise<string>} 분석 결과 텍스트
   */
  async analyzeImage(base64Image, prompt = '이 이미지에 무엇이 보이나요? 한국어로 답해주세요.', numPredict = 4096) {
    // data:image/jpeg;base64, 접두사 제거
    const imageData = base64Image.replace(/^data:image\/\w+;base64,/, '');

    try {
      const response = await fetch(`${this.ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt: prompt,
          images: [imageData],
          stream: false,
          options: {
            num_predict: numPredict
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Ollama 응답 오류: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      // thinking 모델: response에 최종 답변, thinking에 추론 과정
      // response가 있으면 우선 사용, 없으면 thinking에서 추출 시도
      let result = data.response;
      if (!result && data.thinking) {
        // thinking에서 JSON 배열이나 의미있는 텍스트 추출
        const jsonMatch = data.thinking.match(/\[\s*(?:"[XOxo]"|null)(?:\s*,\s*(?:"[XOxo]"|null)){8}\s*\]/);
        if (jsonMatch) {
          result = jsonMatch[0];
        } else {
          result = data.thinking;
        }
      }
      return result || '분석 결과 없음';
    } catch (error) {
      console.error('❌ 이미지 분석 오류:', error.message);
      throw error;
    }
  }

  /**
   * Ollama 서버 상태 확인
   */
  async checkOllamaStatus() {
    try {
      const response = await fetch(`${this.ollamaUrl}/api/tags`);
      if (response.ok) {
        const data = await response.json();
        const models = data.models || [];
        const hasVisionModel = models.some(m => m.name.includes('qwen3-vl'));
        return {
          online: true,
          models: models.map(m => m.name),
          hasVisionModel
        };
      }
      return { online: false, models: [], hasVisionModel: false };
    } catch {
      return { online: false, models: [], hasVisionModel: false };
    }
  }
}

// 모듈로 사용할 경우
if (require.main === module) {
  // 직접 실행 테스트
  const analyzer = new WebCamAnalyzer();
  analyzer.checkOllamaStatus().then(status => {
    console.log('📷 WebCamAnalyzer 상태:', status);
  });
} else {
  module.exports = WebCamAnalyzer;
}
