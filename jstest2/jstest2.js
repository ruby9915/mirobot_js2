const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const readline = require('readline');

// wlkata miribot ?°ê²° ?´ëž˜??
class MiribotConnection {
  constructor(portName = 'COM3', baudRate = 115200) {
    this.portName = portName;
    this.baudRate = baudRate;
    this.port = null;
    this.parser = null;
    this.isConnected = false;
  }

  // ë¡œë´‡ê³??°ê²°
  async connect() {
    return new Promise((resolve, reject) => {
      try {
        this.port = new SerialPort({
          path: this.portName,
          baudRate: this.baudRate,
          dataBits: 8,
          parity: 'none',
          stopBits: 1
        });

        // ?°ì´???Œì‹±???„í•œ parser ?¤ì •
        this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

        this.port.on('open', () => {
          console.log(`Miribot connected on port ${this.portName}`);
          this.isConnected = true;
          resolve(true);
        });

        this.port.on('error', (err) => {
          console.error('Connection error:', err.message);
          this.isConnected = false;
          reject(err);
        });

        // ?°ì´???˜ì‹  ?´ë²¤??
        this.parser.on('data', (data) => {
          console.log('Received:', data);
        });

      } catch (error) {
        reject(error);
      }
    });
  }

  // ëª…ë ¹???„ì†¡
  async sendCommand(command) {
    return new Promise((resolve, reject) => {
      if (!this.isConnected) {
        reject(new Error('Robot is not connected'));
        return;
      }

      this.port.write(command + '\n', (err) => {
        if (err) {
          console.error('Error sending command:', err.message);
          reject(err);
        } else {
          console.log('Sent:', command);
          resolve(true);
        }
      });
    });
  }

  // G-code ëª…ë ¹???„ì†¡
  async sendGCode(gcode) {
    return this.sendCommand(gcode);
  }

  // ???¬ì??˜ìœ¼ë¡??´ë™
  async goHome() {
    return this.sendGCode('o105=8');
  }

  // ê°ë„ ëª¨ë“œ ?ì ?¼ë¡œ ?´ë™
  async goZero() {
    return this.sendGCode('M21 G90 G00 X0 Y0 Z0 A0 B0 C0');
  }

  // ?¨ì¼ ê´€??ê°ë„ ?¤ì •
  async moveJoint(jointNum, angle) {
    const joints = { 1: 'X', 2: 'Y', 3: 'Z', 4: 'A', 5: 'B', 6: 'C' };
    if (!joints[jointNum]) {
      throw new Error('Joint number must be 1, 2, 3, 4, 5, or 6');
    }
    const cmd = `M21 G90 G00 ${joints[jointNum]}${angle}`;
    return this.sendGCode(cmd);
  }

  // ?°ê²° ?´ì œ
  disconnect() {
    return new Promise((resolve, reject) => {
      if (this.port && this.port.isOpen) {
        this.port.close((err) => {
          if (err) {
            reject(err);
          } else {
            console.log('Miribot disconnected');
            this.isConnected = false;
            resolve(true);
          }
        });
      } else {
        resolve(true);
      }
    });
  }

  // ?¬ìš© ê°€?¥í•œ ?¬íŠ¸ ëª©ë¡ ì¡°íšŒ
  static async listPorts() {
    const ports = await SerialPort.list();
    console.log('Available ports:');
    ports.forEach(port => {
      console.log(`- ${port.path}: ${port.manufacturer || 'Unknown'}`);
    });
    return ports;
  }

  // ?¤ë³´?œë¡œ ê´€???œì–´?˜ê¸°
  async manualControl() {
    let selectedJoint = 1;
    const angleStep = 5; // ??ë²ˆì— ?€ì§ì¼ ê°ë„
    const jointAngles = [0, 0, 0, 0, 0, 0]; // X, Y, Z, A, B, C ?„ìž¬ ê°ë„
    const jointNames = ['X(1)', 'Y(2)', 'Z(3)', 'A(4)', 'B(5)', 'C(6)'];

    console.log('\n=== ?¤ë³´???œì–´ ëª¨ë“œ ===');
    console.log('1-6: ê´€??? íƒ');
    console.log('A: ? íƒ??ê´€??ê°ë„ ê°ì†Œ (-)');
    console.log('D: ? íƒ??ê´€??ê°ë„ ì¦ê? (+)');
    console.log('H: ?ˆìœ¼ë¡??´ë™');
    console.log('0: ?„ì²´ ?ì ?¼ë¡œ ?´ë™');
    console.log('Q: ì¢…ë£Œ\n');

    const printStatus = () => {
      console.clear();
      console.log('\n=== ?¤ë³´???œì–´ ëª¨ë“œ ===');
      console.log('1-6: ê´€??? íƒ | A: ê°ë„- | D: ê°ë„+ | H: ??| 0: ?ì  | Q: ì¢…ë£Œ\n');
      console.log('?„ìž¬ ê°ë„:');
      jointAngles.forEach((angle, idx) => {
        const marker = idx + 1 === selectedJoint ? '?‘‰' : '  ';
        console.log(`${marker} ${jointNames[idx]}: ${angle.toFixed(1)}Â°`);
      });
      console.log(`\n? íƒ??ê´€?? ${jointNames[selectedJoint - 1]}\n`);
    };

    printStatus();

    // Raw ëª¨ë“œë¡????…ë ¥ ë°›ê¸°
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }

    return new Promise((resolve) => {
      const keyHandler = async (str, key) => {
        if (key.ctrl && key.name === 'c') {
          cleanup();
          return;
        }

        try {
          // ê´€??? íƒ (1-6)
          if (key.name >= '1' && key.name <= '6') {
            selectedJoint = parseInt(key.name);
            printStatus();
          }
          // A?? ê°ë„ ê°ì†Œ
          else if (key.name === 'a') {
            jointAngles[selectedJoint - 1] -= angleStep;
            await this.moveJoint(selectedJoint, jointAngles[selectedJoint - 1]);
            printStatus();
          }
          // D?? ê°ë„ ì¦ê?
          else if (key.name === 'd') {
            jointAngles[selectedJoint - 1] += angleStep;
            await this.moveJoint(selectedJoint, jointAngles[selectedJoint - 1]);
            printStatus();
          }
          // H?? ?ˆìœ¼ë¡?
          else if (key.name === 'h') {
            console.log('\n???¬ì??˜ìœ¼ë¡??´ë™ ì¤?..');
            await this.goHome();
            jointAngles.fill(0);
            await new Promise(resolve => setTimeout(resolve, 3000));
            printStatus();
          }
          // 0?? ?ì ?¼ë¡œ
          else if (key.name === '0') {
            console.log('\n?ì ?¼ë¡œ ?´ë™ ì¤?..');
            await this.goZero();
            jointAngles.fill(0);
            await new Promise(resolve => setTimeout(resolve, 2000));
            printStatus();
          }
          // Q?? ì¢…ë£Œ
          else if (key.name === 'q') {
            cleanup();
          }
        } catch (error) {
          console.error('\n?¤ë¥˜:', error.message);
          await new Promise(resolve => setTimeout(resolve, 1000));
          printStatus();
        }
      };

      const cleanup = () => {
        process.stdin.removeListener('keypress', keyHandler);
        if (process.stdin.isTTY) {
          process.stdin.setRawMode(false);
        }
        process.stdin.pause();
        console.log('\n?œì–´ ì¢…ë£Œ\n');
        resolve();
      };

      process.stdin.on('keypress', keyHandler);
    });
  }
}

// ?¬ìš© ?ˆì œ
async function main() {
  // ?¬íŠ¸ ëª©ë¡ ?•ì¸
  await MiribotConnection.listPorts();

  // Miribot ?°ê²° (?¬íŠ¸ ?´ë¦„???¤ì œ ?˜ê²½??ë§žê²Œ ?˜ì •)
  const robot = new MiribotConnection('COM3', 115200);

  try {
    // ?°ê²°
    await robot.connect();
    
    await new Promise(resolve => setTimeout(resolve, 1000));

    // ???¬ì??˜ìœ¼ë¡??´ë™
    console.log('???¬ì??˜ìœ¼ë¡??´ë™ ì¤?..');
    await robot.goHome();
    
    await new Promise(resolve => setTimeout(resolve, 3000));

    // ?¤ë³´???œì–´ ëª¨ë“œ ?œìž‘
    await robot.manualControl();

    // ?°ê²° ?´ì œ
    await robot.disconnect();

  } catch (error) {
    console.error('Error:', error.message);
    await robot.disconnect();
  }
}

// ?¤í–‰
main();

module.exports = MiribotConnection;
