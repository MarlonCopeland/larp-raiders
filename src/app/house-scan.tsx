/**
 * House scan (host / parent): 1 place the Home Base card → 2 look at it to align →
 * 3 walk slowly through each room → 4 Finish (understand + plan) → house-review.
 */
import { ViroARSceneNavigator, ViroDetectionEvent, ViroObjectDetector } from '@reactvision/react-viro';
import { Asset } from 'expo-asset';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HouseScanScene } from '../ar/HouseScanScene';
import { MARKER_IMAGE, MARKER_PRINT_IMAGE } from '../house/marker';
import { RawDetection } from '../house/observe';
import { buildFromScan, houseSeed, observationsFromScan, planForRaid } from '../house/pipeline';
import { hitTestScreen, useHouseDraft, useHouseScan, useRoomFrame } from '../house/store';
import { DETECT_CATEGORIES, fuseObjects, mergePlanes } from '../house/understand';
import { Body, Button, Card, Screen, Title } from '../ui/kit';
import { T } from '../ui/theme';

type Step = 'card' | 'align' | 'scan' | 'processing';

/** Android has no worldPosition: raycast at most this many bbox centres per second. */
const HIT_TESTS_PER_SEC = 4;

export default function HouseScan() {
  const [step, setStep] = useState<Step>('card');

  useEffect(() => {
    useHouseScan.getState().reset();
    useRoomFrame.getState().reset();
  }, []);

  if (step === 'card') return <CardStep onNext={() => setStep('align')} />;
  return <ArSteps step={step} setStep={setStep} />;
}

function CardStep({ onNext }: { onNext: () => void }) {
  const share = async () => {
    try {
      if (Platform.OS === 'ios') {
        const [asset] = await Asset.loadAsync(MARKER_PRINT_IMAGE);
        if (asset.localUri) {
          await Share.share({ url: asset.localUri });
          return;
        }
      }
      await Share.share({
        message:
          'Larp Raiders Home Base card: open the House Raid screen on the host phone and screenshot the card, then print it so the black square is exactly 20 cm wide.',
      });
    } catch {
      // Sharing cancelled.
    }
  };
  return (
    <Screen footer={<Button label="The card is on the floor" onPress={onNext} large />}>
      <Title kicker="House Raid · step 1 of 3" sub="The card is the shared anchor every phone aligns to.">
        Place the Home Base card
      </Title>
      <Card style={styles.cardBox}>
        <Image source={MARKER_IMAGE} style={styles.marker} resizeMode="contain" />
      </Card>
      <Body>1. Print the card so the black square is exactly 20 cm wide (print at 100 %).</Body>
      <Body>2. Lay it flat on the floor somewhere central (a hallway is ideal) where it can stay between raids.</Body>
      <Body>3. Don't move it after scanning: every phone uses it to find the caches.</Body>
      <Body dim>Nothing leaves this phone. The scan stores shapes and labels only, never camera images.</Body>
      <Button label="Share / print the card" kind="secondary" onPress={share} style={{ marginTop: 12 }} />
    </Screen>
  );
}

function ArSteps({ step, setStep }: { step: Step; setStep: (s: Step) => void }) {
  const frame = useRoomFrame((s) => s.frame);
  const version = useHouseScan((s) => s.version);
  const detectorOn = useHouseScan((s) => s.detectorOn);
  const detectorError = useHouseScan((s) => s.detectorError);
  const [error, setError] = useState<string | null>(null);
  const hitBudget = useRef({ at: 0, n: 0 });

  // Auto-advance once aligned.
  useEffect(() => {
    if (step === 'align' && frame) setStep('scan');
  }, [step, frame, setStep]);

  const stats = useMemo(() => {
    if (!frame) return { floor: 0, walls: 0, objects: [] as string[], planes: Object.keys(useHouseScan.getState().planes).length };
    const s = useHouseScan.getState();
    const o = observationsFromScan(frame, Object.values(s.planes), s.detections);
    const merged = mergePlanes(o.planes);
    const objs = fuseObjects(o.detections, merged.walls);
    return { floor: merged.floorArea, walls: merged.walls.length, objects: objs.map((x) => x.label), planes: o.planes.length };
  }, [frame, version]);

  const tip = !frame
    ? 'Point the camera at the Home Base card on the floor.'
    : stats.floor < 4
      ? 'Sweep the camera slowly across the floor.'
      : stats.walls < 2
        ? 'Pan across the walls of this room.'
        : detectorOn && stats.objects.length === 0
          ? 'Aim at furniture: beds, tables, sofas, dressers.'
          : 'Walk slowly into the next room and keep sweeping. Finish when every room is covered.';

  const onDetection = (e: ViroDetectionEvent) => {
    const now = Date.now();
    const out: RawDetection[] = [];
    for (const d of e.detections ?? []) {
      if (d.worldPosition) {
        out.push({ label: d.label, confidence: d.confidence, world: [d.worldPosition.x, d.worldPosition.y, d.worldPosition.z], at: now });
      } else if (d.screenBoundingBox) {
        const b = hitBudget.current;
        if (now - b.at > 1000) (b.at = now), (b.n = 0);
        if (b.n >= HIT_TESTS_PER_SEC) continue;
        b.n++;
        const bb = d.screenBoundingBox;
        const label = d.label;
        const confidence = d.confidence;
        void hitTestScreen(bb.x + bb.width / 2, bb.y + bb.height / 2).then((world) => {
          if (world) useHouseScan.getState().addDetections([{ label, confidence, world, at: Date.now() }]);
        });
      }
    }
    useHouseScan.getState().addDetections(out);
  };

  const finish = () => {
    const f = useRoomFrame.getState().frame;
    if (!f) return;
    setStep('processing');
    // Let the spinner render before the (synchronous) crunch.
    setTimeout(() => {
      try {
        const s = useHouseScan.getState();
        const map = buildFromScan(f, Object.values(s.planes), s.detections, { platform: Platform.OS, name: 'Our House' });
        const seed = houseSeed(map);
        const layout = planForRaid(map, { seed, players: 4 });
        useHouseDraft.getState().setDraft({ map, layout, seed, savedId: null });
        router.replace('/house-review');
      } catch (e) {
        setError(String(e));
        setStep('scan');
      }
    }, 50);
  };

  const navigator = useMemo(
    () => <ViroARSceneNavigator style={StyleSheet.absoluteFill} autofocus worldAlignment="Gravity" initialScene={{ scene: HouseScanScene as any }} />,
    [],
  );

  return (
    <View style={styles.fill}>
      {navigator}
      {detectorOn ? (
        <ViroObjectDetector
          style={styles.detector}
          mode="text"
          categories={DETECT_CATEGORIES}
          confidenceThreshold={0.45}
          maxFPS={4}
          maxDetections={8}
          projectToWorld
          onDetection={onDetection}
          onError={(e) => useHouseScan.getState().setDetector(false, e.error)}
        />
      ) : null}
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.topPanel}>
          <Text style={styles.stepText}>{step === 'align' ? 'STEP 2 OF 3 · ALIGN' : step === 'processing' ? 'BUILDING MAP…' : 'STEP 3 OF 3 · SCAN'}</Text>
          <Text style={styles.tip}>{tip}</Text>
          {frame ? (
            <View style={styles.meters}>
              <Meter label="Floor" value={`${stats.floor.toFixed(1)} m²`} good={stats.floor >= 8} />
              <Meter label="Walls" value={`${stats.walls}`} good={stats.walls >= 3} />
              <Meter label="Objects" value={`${stats.objects.length}`} good={stats.objects.length >= 2} />
            </View>
          ) : (
            <Text style={styles.small}>{stats.planes} surfaces seen so far</Text>
          )}
          {stats.objects.length ? (
            <Text style={styles.small} numberOfLines={2}>
              Found: {stats.objects.join(', ')}
            </Text>
          ) : null}
          {error ? <Text style={[styles.small, { color: T.danger }]}>{error}</Text> : null}
        </View>

        <View style={styles.bottomPanel}>
          <View style={styles.row}>
            <Text style={styles.small}>Furniture detection</Text>
            <Switch value={detectorOn} onValueChange={(v) => useHouseScan.getState().setDetector(v)} />
          </View>
          {detectorError ? <Text style={[styles.small, { color: T.amber }]}>Detector unavailable ({detectorError}). Scanning with planes only.</Text> : null}
          <View style={styles.row}>
            <Pressable onPress={() => router.back()} style={styles.ghost}>
              <Text style={styles.ghostText}>Cancel</Text>
            </Pressable>
            <Button label={step === 'processing' ? 'Working…' : 'Finish scan'} onPress={finish} disabled={!frame || step === 'processing'} style={{ flex: 1 }} />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Meter({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <View style={styles.meter}>
      <Text style={[styles.meterValue, { color: good ? T.good : T.amber }]}>{value}</Text>
      <Text style={styles.meterLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  detector: { position: 'absolute', width: 0, height: 0 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'space-between' },
  topPanel: { margin: 12, padding: 12, backgroundColor: 'rgba(6,8,13,0.78)', borderColor: T.edgeDim, borderWidth: 1, borderRadius: 10 },
  bottomPanel: { margin: 12, padding: 12, backgroundColor: 'rgba(6,8,13,0.78)', borderColor: T.edgeDim, borderWidth: 1, borderRadius: 10, gap: 8 },
  stepText: { color: T.edge, fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  tip: { color: T.text, fontSize: 17, fontWeight: '700', marginTop: 4 },
  small: { color: T.dim, fontSize: 13, marginTop: 4 },
  meters: { flexDirection: 'row', gap: 8, marginTop: 8 },
  meter: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 8, paddingVertical: 6 },
  meterValue: { fontSize: 18, fontWeight: '800' },
  meterLabel: { color: T.dim, fontSize: 11, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  ghost: { paddingHorizontal: 14, paddingVertical: 12 },
  ghostText: { color: T.dim, fontSize: 15, fontWeight: '700' },
  cardBox: { alignItems: 'center', marginBottom: 12 },
  marker: { width: 240, height: 240 },
});
