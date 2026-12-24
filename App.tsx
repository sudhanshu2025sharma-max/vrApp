import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StatusBar,
  Platform,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { DeviceMotion } from 'expo-sensors';
import * as ScreenOrientation from 'expo-screen-orientation';
import { buildVrHtml } from './src/vrHtml';

const DEFAULT_MODEL_URL =
  'https://raw.githubusercontent.com/sudhanshu2025sharma-max/vrApp/main/media/NYC_City_VR.glb';

const STEP_BOUNCE_THRESHOLD = 0.065;
const STEP_DEBOUNCE_MS = 300;

type WalkMode = 'step' | 'auto' | 'tilt';

export default function App() {
  const webViewRef = useRef<WebView>(null);
  const [urlInput, setUrlInput] = useState(DEFAULT_MODEL_URL);
  const [vrMode, setVrMode] = useState(true);
  const [walkMode, setWalkMode] = useState<WalkMode>('step');
  const [isPaused, setIsPaused] = useState(false);
  const [showHud, setShowHud] = useState(true);

  const isPausedRef = useRef(false);
  const gravityAvgRef = useRef(9.81);
  const lastStepTimeRef = useRef(0);

  const htmlSource = useMemo(() => ({ html: buildVrHtml(DEFAULT_MODEL_URL) }), []);

  const sendToWebView = (payload: Record<string, unknown>) => {
    webViewRef.current?.postMessage(JSON.stringify(payload));
  };

  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT).catch(() => {});
    DeviceMotion.setUpdateInterval(33);

    const sub = DeviceMotion.addListener((data) => {
      if (!webViewRef.current) return;

      let stepped = false;
      const acc = data.accelerationIncludingGravity;
      if (acc && !isPausedRef.current) {
        const mag = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
        gravityAvgRef.current = gravityAvgRef.current * 0.90 + mag * 0.10;
        const relBounce =
          Math.abs(mag - gravityAvgRef.current) / Math.max(gravityAvgRef.current, 0.5);
        const now = Date.now();

        if (relBounce > STEP_BOUNCE_THRESHOLD && now - lastStepTimeRef.current > STEP_DEBOUNCE_MS) {
          lastStepTimeRef.current = now;
          stepped = true;
        }
      }

      if (data.rotation || stepped) {
        const r = data.rotation;
        sendToWebView({
          t: 'm',
          a: r ? Number((r.alpha || 0).toFixed(4)) : 0,
          b: r ? Number((r.beta || 0).toFixed(4)) : 0,
          g: r ? Number((r.gamma || 0).toFixed(4)) : 0,
          o: data.orientation ?? 90,
          s: stepped ? 1 : 0,
        });
      }
    });

    return () => {
      sub.remove();
      ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

  const togglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    isPausedRef.current = next;
    sendToWebView({ t: 'pause', paused: next });
  };

  const cycleWalkMode = () => {
    const order: WalkMode[] = ['step', 'auto', 'tilt'];
    const next = order[(order.indexOf(walkMode) + 1) % order.length];
    setWalkMode(next);
    sendToWebView({ t: 'walkMode', mode: next });
  };

  const toggleVr = () => {
    const next = !vrMode;
    setVrMode(next);
    sendToWebView({ t: 'vr', enabled: next });
  };

  const walkLabel =
    walkMode === 'step' ? 'Walk: Step' : walkMode === 'auto' ? 'Walk: Auto' : 'Walk: Tilt';

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      <WebView
        ref={webViewRef}
        source={htmlSource}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        mixedContentMode="always"
      />

      {showHud ? (
        <View style={styles.hud}>
          <TextInput
            style={styles.input}
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="Paste .glb URL"
            placeholderTextColor="#94a3b8"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={styles.btn}
            onPress={() => sendToWebView({ t: 'load', url: urlInput.trim() })}
          >
            <Text style={styles.btnText}>Load</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, isPaused ? styles.playBtn : styles.pauseBtn]}
            onPress={togglePause}
          >
            <Text style={styles.btnText}>{isPaused ? '▶ Play' : '⏸ Pause'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.activeBtn]} onPress={cycleWalkMode}>
            <Text style={styles.btnText}>{walkLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btn} onPress={toggleVr}>
            <Text style={styles.btnText}>{vrMode ? 'VR Split' : 'Mono'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => sendToWebView({ t: 'recenter' })}
          >
            <Text style={styles.btnText}>Recenter</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.hideBtn]} onPress={() => setShowHud(false)}>
            <Text style={styles.btnText}>Hide</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.miniRow}>
          <TouchableOpacity
            style={[styles.miniToggle, isPaused ? styles.playBtn : styles.pauseBtn]}
            onPress={togglePause}
          >
            <Text style={styles.miniText}>{isPaused ? '▶ Play' : '⏸ Pause'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.miniToggle} onPress={() => setShowHud(true)}>
            <Text style={styles.miniText}>HUD</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  webview: { flex: 1, backgroundColor: '#000' },
  hud: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 14 : 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    padding: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  input: {
    flex: 1,
    color: '#fff',
    fontSize: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  btn: {
    backgroundColor: '#334155',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 6,
  },
  pauseBtn: { backgroundColor: '#dc2626' },
  playBtn: { backgroundColor: '#16a34a' },
  activeBtn: { backgroundColor: '#b45309' },
  hideBtn: { backgroundColor: '#0f766e' },
  btnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  miniRow: {
    position: 'absolute',
    bottom: 10,
    right: 12,
    flexDirection: 'row',
    gap: 6,
  },
  miniToggle: {
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  miniText: { color: 'rgba(255, 255, 255, 0.9)', fontSize: 11, fontWeight: '600' },
});