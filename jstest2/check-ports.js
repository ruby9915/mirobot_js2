const { SerialPort } = require('serialport');

// 연결된 시리얼 포트 목록 확인
SerialPort.list().then(ports => {
  console.log('연결된 포트 목록:');
  console.log('==================');
  
  if (ports.length === 0) {
    console.log('⚠️ 연결된 시리얼 장치가 없습니다.');
    console.log('\n확인사항:');
    console.log('1. USB 케이블이 제대로 연결되어 있는지 확인');
    console.log('2. 장치 드라이버가 설치되어 있는지 확인');
    console.log('3. 장치 관리자에서 COM 포트 확인');
    return;
  }
  
  ports.forEach((port, index) => {
    console.log(`\n[${index + 1}] 포트: ${port.path}`);
    console.log(`  제조사: ${port.manufacturer || '알 수 없음'}`);
    console.log(`  시리얼 번호: ${port.serialNumber || '알 수 없음'}`);
    console.log(`  제품ID: ${port.productId || '알 수 없음'}`);
    console.log(`  벤더ID: ${port.vendorId || '알 수 없음'}`);
    console.log(`  위치ID: ${port.locationId || '알 수 없음'}`);
    console.log(`  PnP ID: ${port.pnpId || '알 수 없음'}`);
    
    // 장치 유형 추측
    if (port.manufacturer) {
      const mfg = port.manufacturer.toLowerCase();
      if (mfg.includes('pixy') || mfg.includes('charmed')) {
        console.log('  ⭐ 픽시캠일 가능성 있음!');
      } else if (mfg.includes('wlkata') || mfg.includes('wch')) {
        console.log('  🤖 로봇 암 (무시)');
      } else if (mfg.includes('arduino')) {
        console.log('  🔧 아두이노');
      } else if (mfg.includes('ftdi')) {
        console.log('  🔌 FTDI 칩 (여러 장치 가능)');
      }
    }
  });
  
  console.log('\n==================');
  console.log(`총 ${ports.length}개의 포트 발견`);
}).catch(err => {
  console.error('포트 목록 가져오기 실패:', err);
});
