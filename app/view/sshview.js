import { ApiOutlined } from '@ant-design/icons';

import React, { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

const SSHView = ({sessionId}) => {
  const termRef = useRef(null);

  useEffect(() => {
    const options = {
      cursorBlink: true, // 光标闪烁
      fontFamily: 'Menlo, Monaco, "DejaVu Sans Mono", monospace',
      fontSize: 14,
      termName: 'xterm-256color',
      // 其他窗口选项...
    };
    console.log("SSHView new with sessionId", sessionId);
    const term = new Terminal(options);
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    
    term.open(termRef.current);
    // 保存终端实例到 ref 中，以便在组件中访问
    termRef.current = term;

    // Write some content to the terminal
    term.write('NxShell2 startup...\r\n');

    // 终端尺寸变化时同步给 pty，避免窗口缩放后显示错位
    const resizeDisposable = term.onResize(({ cols, rows }) => {
      window.electronAPI.sshResize({ sessionId, cols, rows });
    });
  

    // listen key, term 先获得key，发给nodejs，然后nodejs 发给sshd
    term.focus();
    term.onKey(e => {
      // 回车键
      if (e.domEvent.keyCode === 13) {
        sendKeyToSSHD('\n');
      } else {
        sendKeyToSSHD(e.key);
      }
    });

    // 监听窗口大小变化事件
    const fit = () => {
      try {
        fitAddon.fit();
      } catch (error) {
        console.error('Error fitting terminal:', error);
      }
    };
    let rafId = requestAnimationFrame(fit);

    const handleResize = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(fit);
    };
    window.addEventListener('resize', handleResize);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(termRef.current);
    }

    // 清理函数
    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      resizeDisposable.dispose();
      term.dispose();
    };
  }, []);

  const sendKeyToSSHD = (key) => {
    try {
      // Add logic to send key to sshd
      window.electronAPI.sshRecvKey({ value: key, sessionId });
    } catch (error) {
      console.error('Error sending key to sshd:', error);
    }
  };

  useEffect(() => {
    const updateSSHContentsArea = (body) => {
      // 因为ssh-contents就一个，所有view 都坚挺这个消息
      // 因此要识别是不是要给本实例的显示内容。
      if (termRef.current && body.sessionId == sessionId) {
        termRef.current.write(body.contents);
      }
    };

    const removeContentsListener = window.electronAPI.onUpdateSSHContentsArea(updateSSHContentsArea);
    const removeExitListener = window.electronAPI.onSSHExit((body) => {
      if (termRef.current && body.sessionId == sessionId) {
        termRef.current.write(`\r\n[SSH 会话已结束, exit code: ${body.exitCode}]\r\n`);
      }
    });

    return () => {
      removeContentsListener();
      removeExitListener();
    };
  }, []);

  return (
    <div ref={termRef}></div>
  )
};

export default SSHView;

export const SSHViewNavMenu = (idx) => {
  return {
    label: 'SSH 链接',
    key: 'ssh' + idx,
    title: 'ssh' + idx,
    icon: <ApiOutlined/>,
  }
}
