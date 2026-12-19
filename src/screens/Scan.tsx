import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
  type CameraDevice,
  type CameraRef,
} from 'react-native-vision-camera';

import * as FileSystem from 'expo-file-system/legacy';
import { vision, USE_NATIVE_VISION, useExecutorchClassifier, type Candidate } from '@/ai';
import { getModelPath } from '@/data/regionPacks';
import { selectScanClassifier } from '@/ai/scanClassifier';
import { scanCrops, type Aim } from '@/ai/scanCrops';
import { Btn } from '@/components/Btn';
import { CameraScene } from '@/components/CameraScene';
import { IconBtn } from '@/components/IconBtn';
import { PhotoTipsDialog } from '@/components/PhotoTipsDialog';
import { Sticker } from '@/components/Sticker';
import { TabBar } from '@/components/TabBar';
import { useLiveGuess } from '@/ai/useLiveGuess';
import { bugName, useT } from '@/i18n/helpers';
import { track } from '@/lib/analytics';
import { haptics } from '@/lib/haptics';
import { isScanDoubleTap, type Point, type ScanTap } from '@/lib/scanTap';
import { usePersona } from '@/personas/hooks';
import { PB } from '@/tokens/pb';
import { useAppStore, useCurrentRoute } from '@/store/useAppStore';
import { useNav } from '@/store/useNav';

type Phase = 'aim' | 'flash' | 'analyzing';
type Shot = { uri: string; fromCamera: boolean };

/** Live guess: shown from this confidence; snaps on its own when the same species stays this sure. */
const LIVE_SHOW = 0.3;
const AUTO_SNAP = 0.85;
const AUTO_SNAP_STREAK = 2;
/** Pinch-zoom ceiling, as a multiple of the 1× lens. */
const MAX_ZOOM = 10;
/** Longest wait (ms) for focus on the tapped point before snapping anyway. */
const FOCUS_WAIT_MS = 800;
/** A touch that moves less than this (pt) is a tap, not a drag. */
const TAP_SLOP = 10;
const TAP_MAX_MS = 300;
const FOCUS_RING_MS = 1000;
/** Bottom of the top bar and height of the shutter row + tab bar (pt). */
const TOP_BAR_BOTTOM = 96;
const CONTROLS_HEIGHT = 210;
/** Reticle size (pt) and centre height (fraction of the screen). The classifier crops around it. */
const RETICLE = 220;
const RETICLE_TOP = 0.46;

function touchDistance(e: GestureResponderEvent): number {
  const [a, b] = e.nativeEvent.touches;
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
}

/**
 * The device zoom factor that looks like the usual 1× camera. A multi-lens ("virtual") back camera
 * that includes the ultra-wide starts at the ultra-wide (factor 1); the main lens takes over at
 * the first switch-over factor. Keeping the virtual device lets iPhones switch to macro up close.
 */
function oneX(device: CameraDevice): number {
  const hasUltraWide = device.physicalDevices.some((d) => d.type === 'ultra-wide-angle');
  return hasUltraWide && device.zoomLensSwitchFactors.length ? device.zoomLensSwitchFactors[0]! : device.minZoom;
}

export function Scan() {
  const { go, back } = useNav();
  const persona = useAppStore((s) => s.persona);
  const language = useAppStore((s) => s.language);
  const screen = useWindowDimensions();
  const setLastPhotoUri = useAppStore((s) => s.setLastPhotoUri);
  const minConfidence = useAppStore((s) => s.profile.minConfidence);
  const P = usePersona(persona);
  const t = useT();
  const route = useCurrentRoute();
  const hint = (route.params as { hint?: string } | undefined)?.hint ?? 'lady';

  const activeRegionId = useAppStore((s) => s.activeRegion);
  const activeLabelMap = useAppStore((s) => s.activeLabelMap);
  const modelSource = activeRegionId && FileSystem.documentDirectory
    ? getModelPath(FileSystem.documentDirectory, activeRegionId)
    : null;

  // ExecuTorch on-device classifier. Driven by the active region
  // pack — modelSource is its .pte path on disk, labelMap maps scientific
  // names to class indices. preventLoad keeps it dormant until both
  // USE_NATIVE_VISION is on and a pack has been installed.
  const executorch = useExecutorchClassifier({
    modelSource,
    labelMap: activeLabelMap,
    preventLoad: !USE_NATIVE_VISION || !activeRegionId,
  });

  // Phones identify only with the on-device model. No pack installed → ask
  // the user to install one; the web preview (no ExecuTorch) uses the mock.
  const isWeb = Platform.OS === 'web';
  const needsPack = USE_NATIVE_VISION && !isWeb && !activeRegionId;
  const modelLoading =
    USE_NATIVE_VISION && !isWeb && !!activeRegionId && !executorch.isReady && !executorch.error;
  // The pack is installed but its model didn't load: usually its file was deleted in Region detail.
  const modelMissing = USE_NATIVE_VISION && !isWeb && !!activeRegionId && !!executorch.error;
  const showToast = useAppStore((s) => s.showToast);

  const permission = useCameraPermission();
  const device = useCameraDevice('back');
  const photoOutput = usePhotoOutput({ qualityPrioritization: 'balanced' });
  const cameraRef = useRef<CameraRef | null>(null);

  const [phase, setPhase] = useState<Phase>('aim');
  const [shot, setShot] = useState<Shot | null>(null);
  const [tapPoint, setTapPoint] = useState<Point | null>(null);
  const [focusPoint, setFocusPoint] = useState<Point | null>(null);
  const manualFocus = useRef(false);
  const captureInFlight = useRef(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  useEffect(() => {
    if (!focusPoint) return;
    const id = setTimeout(() => setFocusPoint(null), FOCUS_RING_MS);
    return () => clearTimeout(id);
  }, [focusPoint]);
  // The guide's hint is a greeting, not a status: show it on arrival, then get out of the way.
  const [tipVisible, setTipVisible] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setTipVisible(false), 6000);
    return () => clearTimeout(id);
  }, []);
  const [flash, setFlash] = useState(false);
  // Live guesses from the preview, cropped to the reticle (the root fills the window).
  const live = useLiveGuess({
    enabled: phase === 'aim' && !!device && permission.hasPermission && executorch.isReady,
    classify: executorch.classify,
    cameraRef,
    reticle: {
      x: screen.width / 2 - RETICLE / 2,
      y: screen.height * RETICLE_TOP - RETICLE / 2,
      width: RETICLE,
      height: RETICLE,
    },
  });
  const liveGuess = live.guess && live.guess.confidence >= LIVE_SHOW ? live.guess : null;
  // Screen size, to find the reticle in the photo. The preview fills this view.
  const view = useRef({ width: 0, height: 0 }).current;
  // Where the last photo was searched (view coordinates), for a shared training photo.
  const aimRef = useRef<Aim | undefined>(undefined);
  const onLayout = (e: LayoutChangeEvent) => Object.assign(view, e.nativeEvent.layout);

  // Zoom is relative to the 1× lens, so pinching scales it consistently on multi-lens devices.
  const [zoom, setZoom] = useState(1);
  const zoomFormat = useMemo(() => new Intl.NumberFormat(language, { maximumFractionDigits: 1 }), [language]);
  const zoomLabel = zoomFormat.format(zoom);
  const base = device ? oneX(device) : 1;
  const minZoom = device ? device.minZoom / base : 1;
  const maxZoom = device ? Math.min(MAX_ZOOM, device.maxZoom / base) : 1;
  const gesture = useRef({
    startDist: 0, startZoom: 1, zoom: 1, min: 1, max: 1,
    startedAt: null as number | null,
    tapCancelled: false,
    firstTap: null as ScanTap | null,
    onTap: (_point: Point, _startedAt: number) => {},
  }).current;
  Object.assign(gesture, { zoom, min: minZoom, max: maxZoom });
  // A zoom changes what the reticle covers: map it onto the camera again.
  useEffect(() => live.onPreviewStarted(), [zoom, live.onPreviewStarted]);
  const gestureResponder = useRef(
    PanResponder.create({
      // Buttons sit deeper and claim their touches first; every other touch on the screen is the
      // camera's, overlays like the reticle included (sibling layers under them would never see it).
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
      onPanResponderGrant: (e) => {
        gesture.startedAt = performance.now();
        gesture.tapCancelled = e.nativeEvent.touches.length > 1;
        gesture.startDist = touchDistance(e);
        gesture.startZoom = gesture.zoom;
      },
      onPanResponderStart: (e) => {
        if (e.nativeEvent.touches.length > 1) gesture.tapCancelled = true;
      },
      onPanResponderMove: (e, g) => {
        if (Math.hypot(g.dx, g.dy) >= TAP_SLOP) gesture.tapCancelled = true;
        const dist = touchDistance(e);
        if (!dist) return;
        gesture.tapCancelled = true;
        // A second finger that lands after the grant starts the pinch here.
        if (!gesture.startDist) {
          gesture.startDist = dist;
          gesture.startZoom = gesture.zoom;
          return;
        }
        const next = gesture.startZoom * (dist / gesture.startDist);
        setZoom(Math.min(gesture.max, Math.max(gesture.min, next)));
      },
      onPanResponderRelease: (_e, g) => {
        const startedAt = gesture.startedAt;
        gesture.startedAt = null;
        gesture.startDist = 0;
        // The root fills the screen, so page coordinates are view coordinates.
        if (!gesture.tapCancelled && startedAt !== null && performance.now() - startedAt <= TAP_MAX_MS) {
          gesture.onTap({ x: g.x0, y: g.y0 }, startedAt);
        } else {
          gesture.firstTap = null;
        }
      },
      onPanResponderTerminate: () => {
        gesture.startDist = 0;
        gesture.startedAt = null;
        gesture.firstTap = null;
      },
    }),
  ).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const reticleRotate = useRef(new Animated.Value(0)).current;

  // Loops run until stopped, also after the screen is gone: stop them on unmount.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  useEffect(() => {
    if (phase !== 'analyzing') return;
    const loop = Animated.loop(
      Animated.timing(reticleRotate, {
        toValue: 1,
        duration: 3000,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reticleRotate]);

  /**
   * Run the (mock or native) classifier on a captured/picked photo and
   * route to Result / Disambiguate / NoMatch based on the confidence
   * spread. Holds the analysing animation for ~2 s so the UX feels
   * deliberate even when inference is sub-100 ms.
   */
  const classifyAndRoute = (photoUri: string | null, fromCamera: boolean, tap: Point | null = null) => {
    if (photoUri) setLastPhotoUri(photoUri);
    const startedAt = Date.now();
    void (async () => {
      let candidates: Candidate[] = [];
      try {
        // The model runs one input at a time: let a live guess in flight finish first.
        await live.idle();
        const classifyFn = selectScanClassifier({
          useNativeVision: USE_NATIVE_VISION,
          executorch,
          fallback: isWeb ? vision : undefined,
        });
        if (!classifyFn) {
          // Pack installed but the model isn't loaded yet: say so, don't guess.
          haptics.warning();
          showToast({ text: t('scan.modelNotReady'), icon: '⏳', bg: PB.yellow });
          setShot(null);
          setTapPoint(null);
          captureInFlight.current = false;
          setPhase('aim');
          return;
        }
        // Classify crops around the tap, or search the reticle (camera) / photo centre (gallery),
        // not the whole frame squashed to the model input. The web mock ignores the frame.
        const aim: Aim | undefined = view.width > 0
          ? {
              view,
              fit: fromCamera ? 'cover' : 'contain',
              ...(fromCamera ? { reticle: { cx: view.width / 2, cy: view.height * RETICLE_TOP, side: RETICLE } } : {}),
              ...(tap ? { tap } : {}),
            }
          : undefined;
        aimRef.current = aim;
        const frame = photoUri && !isWeb ? await scanCrops(photoUri, aim) : photoUri;
        candidates = await classifyFn(frame, { hint, topK: 3 });
      } catch {
        candidates = [];
      }
      const minHold = 2200 - (Date.now() - startedAt);
      setTimeout(() => {
        track('scan:complete'); // that a scan finished, never what it found
        // Anything under the user's floor can't be added to the Dex at all.
        const floor = minConfidence / 100;
        const viable = candidates.filter((c) => c.confidence >= floor);
        const top = viable[0];
        const second = viable[1];
        const confident =
          top &&
          top.confidence >= Math.max(0.7, floor) &&
          (!second || top.confidence - second.confidence >= 0.15);

        // The model's guesses go along, for "Name it yourself" ("The model thought: …").
        const top3 = candidates.slice(0, 3).map((c) => c.bugId);
        const top3p = candidates.slice(0, 3).map((c) => c.confidence);
        const shotAim = aimRef.current;
        if (confident && top) {
          haptics.success();
          go('result', {
            id: top.bugId,
            conf: Math.round(top.confidence * 100),
            top3,
            top3p,
            ...(shotAim ? { aim: shotAim } : {}),
            ...(photoUri ? { photoUri } : {}),
          });
        } else if (viable.length >= 2) {
          haptics.select();
          go('disambiguate', {
            candidates: viable.map((c) => c.bugId),
            confs: viable.map((c) => Math.round(c.confidence * 100)),
            top3,
            top3p,
            ...(shotAim ? { aim: shotAim } : {}),
            ...(photoUri ? { photoUri } : {}),
          });
        } else if (top) {
          // One plausible species above the floor, just not a sure one: show it with its confidence.
          haptics.select();
          go('result', {
            id: top.bugId,
            conf: Math.round(top.confidence * 100),
            top3,
            top3p,
            ...(shotAim ? { aim: shotAim } : {}),
            ...(photoUri ? { photoUri } : {}),
          });
        } else {
          haptics.warning();
          go('nomatch', { top3, top3p, ...(shotAim ? { aim: shotAim } : {}), ...(photoUri ? { photoUri } : {}) });
        }
      }, Math.max(0, minHold));
    })();
  };

  /** Freeze the photo on screen and classify it: around `tap`, or auto search when null. */
  const analyse = (next: Shot, tap: Point | null) => {
    setShot(next);
    setTapPoint(tap);
    setPhase('analyzing');
    classifyAndRoute(next.uri, next.fromCamera, tap);
  };

  const focusAt = (point: Point) =>
    device?.supportsFocusMetering ? cameraRef.current?.focusTo(point).catch(() => undefined) : undefined;

  /** Snap a photo. A double tap aims the search at that point. The shutter uses the reticle. */
  const shutter = async (tap: Point | null = null) => {
    if (phase !== 'aim' || captureInFlight.current || tipsOpen) return;
    gesture.firstTap = null;
    if (needsPack || modelMissing) {
      haptics.warning();
      return;
    }
    captureInFlight.current = true;
    haptics.tap();
    setPhase('flash');
    setFocusPoint(null);
    setTapPoint(tap);

    // Focus on the tapped bug first (continuous autofocus likes the leaf behind a small one), but
    // never hold the shot for long: a focus that can't settle still beats a missed bug.
    const focus = tap ? focusAt(tap) : undefined;
    if (focus) {
      await Promise.race([
        focus,
        new Promise((resolve) => setTimeout(resolve, FOCUS_WAIT_MS)),
      ]);
    }
    setFlash(true);
    setTimeout(() => setFlash(false), 180);

    // Snap a real photo if the camera is running; fall back to a null URI (the mock classifier
    // doesn't care) on a simulator, which has no camera. The photo is the whole sensor frame; the
    // preview shows it `cover`ed, which is how scanCrops maps the reticle and the tap onto it.
    let photoUri: string | null = null;
    try {
      const file = device ? await photoOutput.capturePhotoToFile({ enableShutterSound: false }, {}) : null;
      photoUri = file ? `file://${file.filePath}` : null;
    } catch {
      photoUri = null;
    }
    if (photoUri && !isWeb) {
      analyse({ uri: photoUri, fromCamera: true }, tap);
      return;
    }
    setPhase('analyzing');
    classifyAndRoute(photoUri, true, tap);
  };
  // The same species, sure enough, on consecutive live guesses: snap it without a tap.
  const streak = useRef({ bugId: '', count: 0 }).current;
  useEffect(() => {
    const g = live.guess;
    if (manualFocus.current || gesture.startedAt !== null || tipsOpen || !g || g.confidence < AUTO_SNAP) {
      streak.count = 0;
      return;
    }
    streak.count = g.bugId === streak.bugId ? streak.count + 1 : 1;
    streak.bugId = g.bugId;
    if (streak.count >= AUTO_SNAP_STREAK) {
      streak.count = 0;
      void shutter(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.guess]);

  gesture.onTap = (point, startedAt) => {
    const firstTap = gesture.firstTap;
    gesture.firstTap = null;
    if (phase !== 'aim' || captureInFlight.current || tipsOpen) return;
    if (point.y <= TOP_BAR_BOTTOM || point.y >= view.height - CONTROLS_HEIGHT) return;

    if (isScanDoubleTap(firstTap, point, startedAt)) {
      void shutter(point);
      return;
    }
    // Manual aiming gives the user control over when to capture for this Scan visit.
    manualFocus.current = true;
    gesture.firstTap = { point, at: performance.now() };
    if (device?.supportsFocusMetering) {
      setFocusPoint(point);
      void focusAt(point);
    }
  };

  const pickFromGallery = async () => {
    if (phase !== 'aim' || captureInFlight.current) return;
    gesture.firstTap = null;
    if (needsPack || modelMissing) {
      haptics.warning();
      return;
    }
    captureInFlight.current = true;
    // The system photo picker needs no library permission (iOS PHPicker, Android photo
    // picker); asking first made a once-denied prompt silently kill this button.
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.length) {
        captureInFlight.current = false;
        return;
      }
      const photoUri = result.assets[0]?.uri ?? null;
      haptics.tap();
      if (photoUri && !isWeb) {
        analyse({ uri: photoUri, fromCamera: false }, null);
        return;
      }
      setPhase('analyzing');
      classifyAndRoute(photoUri, false);
    } catch {
      captureInFlight.current = false;
      haptics.warning();
      showToast({ text: t('scan.galleryFailed'), icon: '⚠️', bg: PB.red });
    }
  };

  /**
   * Permission states:
   *   - granted: show real camera (a simulator has no camera device: the drawn scene stands in)
   *   - not asked yet: show prompt CTA
   *   - denied: explain how to enable in Settings
   */
  const cameraReady = permission.hasPermission;

  return (
    // Tap and pinch handlers on the root: touches bubble up through ancestors only, so a sibling
    // layer under the overlays (focus box, tip card) would never see them.
    <View style={styles.root} onLayout={onLayout} {...(cameraReady ? gestureResponder.panHandlers : {})}>
      {cameraReady && device ? (
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          outputs={[photoOutput, live.frameOutput]}
          onPreviewStarted={live.onPreviewStarted}
          // Paused while the frozen photo is analysed.
          isActive={phase !== 'analyzing'}
          zoom={base * zoom}
          resizeMode="cover"
        />
      ) : (
        <CameraScene />
      )}

      {shot && phase === 'analyzing' && (
        // The frozen photo, shown as the preview showed it (camera) or whole (gallery), so the
        // tap ring sits where the search looks (scanCrops' `fit`).
        <View style={[StyleSheet.absoluteFill, styles.shotLayer]} pointerEvents="none">
          <Image
            source={{ uri: shot.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode={shot.fromCamera ? 'cover' : 'contain'}
          />
        </View>
      )}

      {cameraReady && device && phase === 'aim' && (
        <View style={styles.zoomWrap} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('scan.zoomLevel', { zoom: zoomLabel })}
            accessibilityHint={t('scan.resetZoom')}
            onPress={() => {
              gesture.firstTap = null;
              setFocusPoint(null);
              setZoom(1);
            }}
            style={styles.zoomChip}
          >
            <Text style={styles.zoomText}>{zoomLabel}×</Text>
          </Pressable>
        </View>
      )}

      {phase === 'analyzing' && <View style={styles.tint} />}
      {focusPoint && phase === 'aim' && (
        <View pointerEvents="none" style={[styles.tapRing, styles.focusRing, { left: focusPoint.x - 36, top: focusPoint.y - 36 }]} />
      )}
      {tapPoint && <View pointerEvents="none" style={[styles.tapRing, { left: tapPoint.x - 36, top: tapPoint.y - 36 }]} />}
      {flash && <View style={styles.flash} />}

      <View style={styles.topbar}>
        <IconBtn onPress={back} size={42} fs={18}>✕</IconBtn>
        <View
          style={[
            styles.statusPill,
            { backgroundColor: phase === 'analyzing' ? PB.yellow : PB.green },
          ]}
        >
          <Animated.View style={[styles.dot, { opacity: pulse }]} />
          <Text style={[styles.statusText, { color: phase === 'analyzing' ? PB.ink : PB.cream }]}>
            {phase === 'analyzing' ? t('scan.analyzing') : t('scan.scanning')}
          </Text>
        </View>
        <View style={{ width: 42 }} />
      </View>

      {!cameraReady && !needsPack && (
        <View style={styles.permissionCard}>
          <Sticker bg={PB.cream} rotate={-1} style={{ padding: 16 }}>
            <Text style={styles.permissionTitle}>{t('scan.permissionTitle')}</Text>
            <Text style={styles.permissionDesc}>
              {permission.canRequestPermission ? t('scan.permissionAsk') : t('scan.permissionDenied')}
            </Text>
            {permission.canRequestPermission && (
              <Btn full bg={PB.ink} color={PB.yellow} onPress={() => void permission.requestPermission()} style={{ marginTop: 12 }}>
                {t('scan.allowCamera')}
              </Btn>
            )}
          </Sticker>
        </View>
      )}

      {needsPack && (
        <View style={styles.permissionCard}>
          <Sticker bg={PB.cream} rotate={-1} style={{ padding: 16 }}>
            <Text style={styles.permissionTitle}>{t('scan.needPackTitle')}</Text>
            <Text style={styles.permissionDesc}>{t('scan.needPackBody')}</Text>
            <Btn full bg={PB.ink} color={PB.yellow} onPress={() => go('settings')} style={{ marginTop: 12 }}>
              {t('scan.needPackCta')}
            </Btn>
          </Sticker>
        </View>
      )}

      {modelMissing && (
        <View style={styles.permissionCard}>
          <Sticker bg={PB.cream} rotate={-1} style={{ padding: 16 }}>
            <Text style={styles.permissionTitle}>{t('scan.modelMissingTitle')}</Text>
            <Text style={styles.permissionDesc}>{t('scan.modelMissingBody')}</Text>
            <Btn full bg={PB.ink} color={PB.yellow} onPress={() => go('region', { id: activeRegionId })} style={{ marginTop: 12 }}>
              {t('scan.modelMissingCta')}
            </Btn>
          </Sticker>
        </View>
      )}

      {modelLoading && (
        <View style={styles.modelBanner}>
          <Text style={styles.modelBannerText}>
            {executorch.downloadProgress > 0
              ? t('scan.modelFetching', { pct: Math.round(executorch.downloadProgress * 100) })
              : t('scan.modelLoading')}
          </Text>
        </View>
      )}

      {!tapPoint && (
      <Animated.View
        style={[
          styles.reticle,
          {
            borderColor: phase === 'analyzing' ? PB.pink : PB.yellow,
            transform: [
              { translateX: -RETICLE / 2 },
              { translateY: -RETICLE / 2 },
              {
                rotate: reticleRotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }),
              },
            ],
          },
        ]}
      >
        <View style={styles.focusTag}>
          <Text style={styles.focusTagText}>
            {phase === 'analyzing' ? t('scan.matching') : t('scan.previewGestures')}
          </Text>
        </View>
      </Animated.View>
      )}

      {liveGuess && phase === 'aim' && (
        // The live top guess, under the reticle.
        <View style={styles.liveWrap} pointerEvents="none">
          <View style={styles.liveChip}>
            <Text style={styles.liveText} numberOfLines={1}>
              {bugName(language, liveGuess.bugId)} · {Math.round(liveGuess.confidence * 100)}%
            </Text>
          </View>
        </View>
      )}

      {(tipVisible || phase === 'analyzing') && (
      <View style={styles.tipWrap}>
        <Sticker bg={PB.cream} rotate={-1.5} style={{ paddingVertical: 10, paddingHorizontal: 12 }}>
          <View style={styles.tipRow}>
            <View style={[styles.tipAvatar, { backgroundColor: P.avatarBg }]}>
              <Text style={{ fontSize: 16 }}>{P.emoji}</Text>
            </View>
            <Text style={styles.tipText}>
              {phase === 'analyzing' ? P.lines.analyzing : P.lines.scanTip}
            </Text>
          </View>
        </Sticker>
      </View>
      )}

      <View style={styles.bottomRow}>
        <IconBtn size={48} fs={22} onPress={pickFromGallery}>🖼️</IconBtn>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('scan.takePhoto')}
          onPress={() => void shutter()}
          style={[styles.shutter, phase !== 'aim' && styles.shutterPressed]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <IconBtn size={48} fs={22} onPress={() => {
          gesture.firstTap = null;
          setTipsOpen(true);
        }} accessibilityLabel={t('scan.tipsTitle')}>💡</IconBtn>
      </View>

      <PhotoTipsDialog visible={tipsOpen} onClose={() => setTipsOpen(false)} />

      <TabBar active="scan" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: PB.ink, overflow: 'hidden' },
  tint: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(20,12,8,0.5)' },
  flash: { ...StyleSheet.absoluteFill, backgroundColor: '#fff', zIndex: 60 },
  topbar: { position: 'absolute', top: 50, left: 12, right: 12, flexDirection: 'row', gap: 8, zIndex: 10 },
  statusPill: {
    flex: 1,
    height: 42,
    paddingHorizontal: 14,
    borderColor: PB.ink,
    borderWidth: 2.5,
    borderRadius: 14,
    shadowColor: PB.ink,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 3, height: 3 },
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 99,
    backgroundColor: PB.cream,
    shadowColor: PB.cream,
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  statusText: { fontSize: 13, fontWeight: '800' },
  zoomWrap: { position: 'absolute', top: 104, left: 0, right: 0, alignItems: 'center', zIndex: 10 },
  zoomChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: PB.cream,
    borderColor: PB.ink,
    borderWidth: 2,
    borderRadius: 99,
    shadowColor: PB.ink,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 2, height: 2 },
  },
  zoomText: { fontSize: 13, fontWeight: '800', color: PB.ink },
  permissionCard: {
    position: 'absolute',
    top: 110,
    left: 16,
    right: 16,
    zIndex: 20,
  },
  permissionTitle: { fontFamily: undefined, fontSize: 18, fontWeight: '800', color: PB.ink },
  permissionDesc: { marginTop: 6, fontSize: 13, color: PB.ink, opacity: 0.75, lineHeight: 18 },
  shotLayer: { backgroundColor: PB.ink },
  tapRing: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderStyle: 'dashed',
    borderColor: PB.pink,
  },
  focusRing: { borderColor: PB.yellow, borderStyle: 'solid', zIndex: 1 },
  reticle: {
    position: 'absolute',
    left: '50%',
    top: `${RETICLE_TOP * 100}%`,
    width: RETICLE,
    height: RETICLE,
    borderWidth: 4,
    borderRadius: 32,
    borderStyle: 'dashed',
  },
  focusTag: {
    position: 'absolute',
    top: -28,
    left: -4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: PB.yellow,
    borderColor: PB.ink,
    borderWidth: 2.5,
    borderRadius: 8,
  },
  focusTagText: { fontSize: 11, fontWeight: '800', color: PB.ink },
  liveWrap: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: `${RETICLE_TOP * 100}%`,
    marginTop: RETICLE / 2 + 14,
    alignItems: 'center',
  },
  liveChip: {
    maxWidth: '100%',
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: PB.cream,
    borderColor: PB.ink,
    borderWidth: 2.5,
    borderRadius: 99,
  },
  liveText: { fontSize: 13, fontWeight: '800', color: PB.ink },
  tipWrap: { position: 'absolute', bottom: 222, left: 12, right: 12, zIndex: 10 },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipAvatar: {
    width: 32,
    height: 32,
    borderRadius: 99,
    borderColor: PB.ink,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipText: { flex: 1, fontSize: 13, color: PB.ink, fontWeight: '600', lineHeight: 17 },
  bottomRow: {
    position: 'absolute',
    bottom: 118, // clears the tab bar (28 + 70)
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 99,
    borderColor: PB.ink,
    borderWidth: 4,
    backgroundColor: PB.red,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: PB.ink,
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 5, height: 5 },
  },
  shutterPressed: {
    shadowOffset: { width: 2, height: 2 },
    transform: [{ translateX: 3 }, { translateY: 3 }],
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 99,
    backgroundColor: PB.cream,
    borderColor: PB.ink,
    borderWidth: 3,
  },
  modelBanner: {
    position: 'absolute',
    bottom: 300,
    left: 12,
    right: 12,
    backgroundColor: PB.ink,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
    zIndex: 10,
  },
  modelBannerText: {
    color: PB.yellow,
    fontSize: 12,
    fontWeight: '700',
  },
});
