import { Grid } from "@react-three/drei";
import { useAppStore } from "../../store/useAppStore";

export type FlightEnvironmentId =
  | "arena"
  | "mountains"
  | "city"
  | "forest"
  | "canyon";

export interface FlightEnvironmentOption {
  id: FlightEnvironmentId;
  name: string;
  shortDesc: string;
}

export const FLIGHT_ENVIRONMENTS: FlightEnvironmentOption[] = [
  {
    id: "arena",
    name: "Test Pad",
    shortDesc: "Open grid & flight rings",
  },
  {
    id: "mountains",
    name: "Mountain Plain",
    shortDesc: "Open valley surrounded by peaks",
  },
  {
    id: "city",
    name: "City Buildings",
    shortDesc: "Skyscrapers, streets & rooftops",
  },
  {
    id: "forest",
    name: "Trees & Plain",
    shortDesc: "Green meadow with tree clusters",
  },
  {
    id: "canyon",
    name: "Desert Canyon",
    shortDesc: "Flat-top mesas & rock pillars",
  },
];

export type ObstacleCollider =
  | {
      kind: "box";
      label: string;
      x: number;
      z: number;
      width: number;
      depth: number;
      height: number;
      landableTop?: boolean;
    }
  | {
      kind: "cylinder";
      label: string;
      x: number;
      z: number;
      radius: number;
      height: number;
      taperTop?: boolean;
    };

// Deterministic Mountain Plain layout
interface MountainDef {
  x: number;
  z: number;
  radius: number;
  height: number;
  color: string;
  snow: boolean;
  collidable: boolean;
}

const MOUNTAINS_LIST: MountainDef[] = [
  // Inner climbable foothills & peaks inside flight zone (-65..65)
  { x: -24, z: -26, radius: 9.5, height: 15, color: "#64748b", snow: true, collidable: true },
  { x: 25, z: -24, radius: 10.5, height: 17, color: "#475569", snow: true, collidable: true },
  { x: -34, z: 12, radius: 11.0, height: 18, color: "#64748b", snow: true, collidable: true },
  { x: 32, z: 18, radius: 9.0, height: 13, color: "#6b7280", snow: false, collidable: true },
  { x: 0, z: -46, radius: 12.0, height: 22, color: "#475569", snow: true, collidable: true },
  { x: -42, z: -44, radius: 11.5, height: 20, color: "#64748b", snow: true, collidable: true },
  { x: 44, z: -42, radius: 11.0, height: 19, color: "#475569", snow: true, collidable: true },
  { x: 18, z: 38, radius: 10.0, height: 14, color: "#6b7280", snow: false, collidable: true },
  { x: -20, z: 40, radius: 10.5, height: 16, color: "#64748b", snow: true, collidable: true },
  // Small grassy hills near plain
  { x: -15, z: -12, radius: 4.5, height: 3.2, color: "#84a96c", snow: false, collidable: true },
  { x: 16, z: -10, radius: 4.0, height: 2.8, color: "#84a96c", snow: false, collidable: true },
  // Distant 360-degree mountain horizon ring
  ...Array.from({ length: 20 }, (_, i) => {
    const angle = (i / 20) * Math.PI * 2;
    const dist = 76 + ((i * 13) % 16);
    const height = 28 + ((i * 11) % 24);
    const radius = 16 + ((i * 7) % 8);
    return {
      x: Math.cos(angle) * dist,
      z: Math.sin(angle) * dist,
      radius,
      height,
      color: i % 2 === 0 ? "#64748b" : "#475569",
      snow: height > 32,
      collidable: false,
    };
  }),
];

// Deterministic City Buildings layout (clear central cross avenues along x=0 and z=0)
interface BuildingDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  accent: string;
  hasSpire?: boolean;
}

const CITY_BUILDINGS: BuildingDef[] = [
  // North-West quadrant (x < -8, z < -8)
  { x: -13, z: -14, width: 6.5, depth: 6.5, height: 14, color: "#cbd5e1", accent: "#38bdf8" },
  { x: -24, z: -13, width: 7.5, depth: 6.0, height: 21, color: "#e2e8f0", accent: "#0284c7", hasSpire: true },
  { x: -13, z: -26, width: 6.5, depth: 7.0, height: 25, color: "#94a3b8", accent: "#38bdf8", hasSpire: true },
  { x: -26, z: -27, width: 8.0, depth: 8.0, height: 11, color: "#e2e8f0", accent: "#64748b" },
  { x: -39, z: -18, width: 8.5, depth: 7.5, height: 18, color: "#cbd5e1", accent: "#2563eb" },
  { x: -38, z: -34, width: 9.0, depth: 8.5, height: 28, color: "#bfdbfe", accent: "#1d4ed8", hasSpire: true },

  // North-East quadrant (x > 8, z < -8)
  { x: 13, z: -14, width: 6.5, depth: 6.5, height: 17, color: "#e2e8f0", accent: "#2563eb" },
  { x: 25, z: -13, width: 7.5, depth: 6.5, height: 10, color: "#cbd5e1", accent: "#0ea5e9" },
  { x: 14, z: -27, width: 7.0, depth: 7.0, height: 23, color: "#bfdbfe", accent: "#1e40af", hasSpire: true },
  { x: 27, z: -27, width: 8.0, depth: 7.5, height: 15, color: "#cbd5e1", accent: "#475569" },
  { x: 40, z: -18, width: 8.0, depth: 8.0, height: 24, color: "#94a3b8", accent: "#38bdf8" },
  { x: 39, z: -35, width: 8.5, depth: 8.5, height: 13, color: "#e2e8f0", accent: "#0284c7" },

  // South-West quadrant (x < -8, z > 8)
  { x: -13, z: 14, width: 6.5, depth: 6.5, height: 12, color: "#cbd5e1", accent: "#0284c7" },
  { x: -25, z: 14, width: 7.5, depth: 6.5, height: 19, color: "#e2e8f0", accent: "#2563eb", hasSpire: true },
  { x: -14, z: 27, width: 7.0, depth: 7.0, height: 20, color: "#94a3b8", accent: "#38bdf8" },
  { x: -28, z: 28, width: 8.0, depth: 8.0, height: 14, color: "#e2e8f0", accent: "#64748b" },

  // South-East quadrant (x > 8, z > 8)
  { x: 13, z: 14, width: 6.5, depth: 6.5, height: 15, color: "#e2e8f0", accent: "#38bdf8" },
  { x: 25, z: 14, width: 7.0, depth: 7.0, height: 22, color: "#bfdbfe", accent: "#1d4ed8", hasSpire: true },
  { x: 14, z: 28, width: 7.0, depth: 7.5, height: 9, color: "#cbd5e1", accent: "#475569" },
  { x: 28, z: 28, width: 8.5, depth: 8.0, height: 18, color: "#94a3b8", accent: "#0ea5e9" },
];

// Deterministic Forest Trees layout (keeping center clearing r > 8.5m open)
interface TreeDef {
  x: number;
  z: number;
  kind: "pine" | "oak";
  scale: number;
}

const FOREST_TREES: TreeDef[] = [
  { x: -10, z: -10, kind: "pine", scale: 1.1 },
  { x: 11, z: -11, kind: "oak", scale: 1.0 },
  { x: -14, z: -20, kind: "oak", scale: 1.25 },
  { x: 9, z: -22, kind: "pine", scale: 1.3 },
  { x: -5, z: -18, kind: "pine", scale: 0.95 },
  { x: 18, z: -16, kind: "pine", scale: 1.2 },
  { x: -22, z: -14, kind: "pine", scale: 1.4 },
  { x: -26, z: -28, kind: "oak", scale: 1.35 },
  { x: -11, z: -32, kind: "pine", scale: 1.5 },
  { x: 5, z: -31, kind: "oak", scale: 1.15 },
  { x: 22, z: -30, kind: "pine", scale: 1.35 },
  { x: 32, z: -22, kind: "oak", scale: 1.3 },
  { x: 34, z: -9, kind: "pine", scale: 1.15 },
  { x: -32, z: -6, kind: "oak", scale: 1.25 },
  { x: -18, z: 6, kind: "pine", scale: 1.05 },
  { x: 16, z: 7, kind: "oak", scale: 1.1 },
  { x: -12, z: 15, kind: "oak", scale: 1.2 },
  { x: 12, z: 16, kind: "pine", scale: 1.25 },
  { x: -25, z: 18, kind: "pine", scale: 1.35 },
  { x: 26, z: 20, kind: "oak", scale: 1.3 },
  { x: -6, z: 24, kind: "pine", scale: 1.0 },
  { x: 6, z: 27, kind: "oak", scale: 1.15 },
  { x: -18, z: 32, kind: "oak", scale: 1.4 },
  { x: 20, z: 34, kind: "pine", scale: 1.45 },
  { x: -38, z: -22, kind: "pine", scale: 1.5 },
  { x: -42, z: 10, kind: "oak", scale: 1.35 },
  { x: 40, z: -36, kind: "pine", scale: 1.5 },
  { x: 42, z: 14, kind: "pine", scale: 1.35 },
  { x: 0, z: -42, kind: "pine", scale: 1.4 },
  { x: -28, z: -44, kind: "pine", scale: 1.55 },
  { x: 28, z: -45, kind: "oak", scale: 1.45 },
  { x: 0, z: 40, kind: "oak", scale: 1.3 },
];

// Deterministic Desert Canyon mesas & pillars
interface MesaDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
}

const CANYON_MESAS: MesaDef[] = [
  // Left & Right Canyon Walls framing a central flight corridor
  { x: -16, z: -18, width: 12, depth: 16, height: 14, color: "#c26d47" },
  { x: 16, z: -18, width: 12, depth: 16, height: 15, color: "#b85d38" },
  { x: -20, z: -38, width: 16, depth: 18, height: 21, color: "#a85232" },
  { x: 20, z: -38, width: 16, depth: 18, height: 19, color: "#c26d47" },
  // Center fly-around rock spires
  { x: 0, z: -28, width: 3.8, depth: 3.8, height: 16, color: "#9a4526" },
  { x: -34, z: 6, width: 14, depth: 14, height: 17, color: "#b85d38" },
  { x: 34, z: 8, width: 14, depth: 15, height: 16, color: "#c26d47" },
  { x: -22, z: 26, width: 13, depth: 12, height: 12, color: "#d07f56" },
  { x: 24, z: 28, width: 14, depth: 12, height: 13, color: "#b85d38" },
];

const ARENA_POSTS: ObstacleCollider[] = [
  { kind: "cylinder", label: "Gate Pylon", x: -1.5, z: -10, radius: 0.14, height: 3.7 },
  { kind: "cylinder", label: "Gate Pylon", x: 1.5, z: -10, radius: 0.14, height: 3.7 },
];

const OBSTACLE_CACHE: Record<FlightEnvironmentId, ObstacleCollider[]> = {
  arena: ARENA_POSTS,
  mountains: MOUNTAINS_LIST.filter((m) => m.collidable).map((m) => ({
    kind: "cylinder" as const,
    label: "Mountain slope",
    x: m.x,
    z: m.z,
    radius: m.radius,
    height: m.height,
    taperTop: true,
  })),
  city: CITY_BUILDINGS.map((b) => ({
    kind: "box" as const,
    label: "City building",
    x: b.x,
    z: b.z,
    width: b.width,
    depth: b.depth,
    height: b.height,
    landableTop: true,
  })),
  forest: FOREST_TREES.map((t) => ({
    kind: "cylinder" as const,
    label: "Tree",
    x: t.x,
    z: t.z,
    radius: (t.kind === "pine" ? 1.55 : 1.75) * t.scale,
    height: (t.kind === "pine" ? 6.2 : 5.4) * t.scale,
    taperTop: t.kind === "pine",
  })),
  canyon: CANYON_MESAS.map((m) => ({
    kind: "box" as const,
    label: "Canyon rock",
    x: m.x,
    z: m.z,
    width: m.width,
    depth: m.depth,
    height: m.height,
    landableTop: true,
  })),
};

export function getEnvironmentObstacles(envId: FlightEnvironmentId): ObstacleCollider[] {
  return OBSTACLE_CACHE[envId];
}

function LaunchHelipad({ padColor = "#334155" }: { padColor?: string }) {
  return (
    <group position={[0, 0.01, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.5, 32]} />
        <meshStandardMaterial color={padColor} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[1.22, 1.38, 32]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
      <mesh position={[-0.28, 0.006, 0]}>
        <boxGeometry args={[0.1, 0.006, 0.85]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0.28, 0.006, 0]}>
        <boxGeometry args={[0.1, 0.006, 0.85]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh position={[0, 0.006, 0]}>
        <boxGeometry args={[0.56, 0.006, 0.1]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  );
}

function WindArrows({ windSpeedMS }: { windSpeedMS: number }) {
  if (windSpeedMS <= 0.2) return null;
  const len = Math.min(2.2, 0.4 + windSpeedMS * 0.1);
  const color = windSpeedMS > 12 ? "#dc2626" : "#0284c7";
  return (
    <group position={[-4, 1.9, -4]}>
      {[-1, 0, 1].map((zOff) => (
        <group key={zOff} position={[0, 0, zOff * 2]}>
          <mesh rotation={[0, 0, -Math.PI / 2]}>
            <cylinderGeometry args={[0.025, 0.025, len, 8]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[len / 2 + 0.12, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.08, 0.22, 8]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ArenaContent({ isDark }: { isDark: boolean }) {
  const gates = [
    { pos: [0, 2.2, -10] as [number, number, number], rotY: 0, color: "#2563eb" },
    { pos: [8, 3.0, -20] as [number, number, number], rotY: -0.5, color: "#0284c7" },
    { pos: [-8, 2.8, -22] as [number, number, number], rotY: 0.5, color: "#16a34a" },
    { pos: [0, 4.0, -32] as [number, number, number], rotY: 0, color: "#d97706" },
  ];

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[240, 240]} />
        <meshStandardMaterial color={isDark ? "#0f172a" : "#f1f5f9"} roughness={0.95} />
      </mesh>
      <Grid
        args={[130, 130]}
        cellSize={1}
        cellThickness={0.5}
        cellColor={isDark ? "#1e293b" : "#cbd5e1"}
        sectionSize={5}
        sectionThickness={1}
        sectionColor={isDark ? "#334155" : "#94a3b8"}
        fadeDistance={75}
        position={[0, 0.002, 0]}
      />
      <LaunchHelipad />
      {gates.map((g, i) => (
        <group key={i} position={g.pos} rotation={[0, g.rotY, 0]}>
          <mesh>
            <torusGeometry args={[1.5, 0.08, 12, 32]} />
            <meshStandardMaterial color={g.color} />
          </mesh>
          <mesh position={[0, -g.pos[1] / 2 - 0.75, 0]}>
            <cylinderGeometry args={[0.06, 0.08, g.pos[1] - 1.5, 10]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
        </group>
      ))}
    </>
  );
}

function MountainsContent() {
  const passGates: Array<{ pos: [number, number, number]; color: string }> = [
    { pos: [0, 4.5, -16], color: "#f97316" },
    { pos: [0, 7.0, -32], color: "#ea580c" },
  ];

  return (
    <>
      {/* Grassy plain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[320, 320]} />
        <meshStandardMaterial color="#c9dfb6" roughness={0.96} />
      </mesh>
      {/* Subtle meadow clearing around takeoff pad */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, 0]} receiveShadow>
        <circleGeometry args={[14, 32]} />
        <meshStandardMaterial color="#d8e8c8" roughness={0.95} />
      </mesh>
      <LaunchHelipad padColor="#475569" />

      {/* Mountains & snow caps */}
      {MOUNTAINS_LIST.map((m, idx) => (
        <group key={idx} position={[m.x, 0, m.z]}>
          <mesh position={[0, m.height / 2, 0]} castShadow receiveShadow>
            <coneGeometry args={[m.radius, m.height, 7]} />
            <meshStandardMaterial color={m.color} roughness={0.92} flatShading />
          </mesh>
          {m.snow && (
            <mesh position={[0, m.height * 0.825, 0]}>
              <coneGeometry args={[m.radius * 0.36, m.height * 0.36, 7]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.8} flatShading />
            </mesh>
          )}
        </group>
      ))}

      {/* Mountain valley waypoint rings */}
      {passGates.map((g, i) => (
        <mesh key={i} position={g.pos}>
          <torusGeometry args={[1.8, 0.09, 10, 32]} />
          <meshStandardMaterial color={g.color} />
        </mesh>
      ))}
    </>
  );
}

function CityContent() {
  const laneDashes = [-52, -40, -28, -16, 16, 28, 40, 52];

  return (
    <>
      {/* City concrete ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[280, 280]} />
        <meshStandardMaterial color="#dce3ec" roughness={0.95} />
      </mesh>

      {/* Main N-S and E-W Asphalt Avenues */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[11, 140]} />
        <meshStandardMaterial color="#475569" roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]} receiveShadow>
        <planeGeometry args={[140, 11]} />
        <meshStandardMaterial color="#475569" roughness={0.9} />
      </mesh>

      {/* Dashed road markings */}
      {laneDashes.map((pos) => (
        <group key={pos}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, pos]}>
            <planeGeometry args={[0.28, 3.6]} />
            <meshBasicMaterial color="#f8fafc" />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[pos, 0.006, 0]}>
            <planeGeometry args={[3.6, 0.28]} />
            <meshBasicMaterial color="#f8fafc" />
          </mesh>
        </group>
      ))}

      <LaunchHelipad padColor="#1e293b" />

      {/* City Buildings */}
      {CITY_BUILDINGS.map((b, idx) => (
        <group key={idx} position={[b.x, 0, b.z]}>
          {/* Main Tower */}
          <mesh position={[0, b.height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[b.width, b.height, b.depth]} />
            <meshStandardMaterial color={b.color} roughness={0.65} metalness={0.1} />
          </mesh>
          {/* Glass / Window Accent Bands */}
          {Array.from(
            { length: Math.max(2, Math.floor(b.height / 4.5)) },
            (_, bandIdx) => {
              const bandY = 2.6 + bandIdx * 4.2;
              if (bandY > b.height - 1.0) return null;
              return (
                <mesh key={bandIdx} position={[0, bandY, 0]}>
                  <boxGeometry args={[b.width + 0.08, 1.15, b.depth + 0.08]} />
                  <meshStandardMaterial
                    color={b.accent}
                    roughness={0.25}
                    metalness={0.35}
                  />
                </mesh>
              );
            }
          )}
          {/* Rooftop parapet & beacon/spire */}
          <mesh position={[0, b.height + 0.25, 0]}>
            <boxGeometry args={[b.width * 0.45, 0.5, b.depth * 0.45]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
          {b.hasSpire && (
            <mesh position={[0, b.height + 2.2, 0]}>
              <cylinderGeometry args={[0.05, 0.1, 3.4, 8]} />
              <meshStandardMaterial color="#94a3b8" />
            </mesh>
          )}
        </group>
      ))}
    </>
  );
}

function ForestContent() {
  return (
    <>
      {/* Meadow Plain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[280, 280]} />
        <meshStandardMaterial color="#c8e3b3" roughness={0.96} />
      </mesh>
      {/* Dirt trail heading north */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, -24]} receiveShadow>
        <planeGeometry args={[4.2, 54]} />
        <meshStandardMaterial color="#dfd3b6" roughness={0.98} />
      </mesh>
      <LaunchHelipad padColor="#475569" />

      {FOREST_TREES.map((t, idx) => (
        <group key={idx} position={[t.x, 0, t.z]} scale={t.scale}>
          {/* Trunk */}
          <mesh position={[0, 1.0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.34, 2.0, 8]} />
            <meshStandardMaterial color="#785138" roughness={0.95} />
          </mesh>
          {t.kind === "pine" ? (
            <>
              <mesh position={[0, 2.7, 0]} castShadow receiveShadow>
                <coneGeometry args={[1.65, 2.4, 8]} />
                <meshStandardMaterial color="#166534" roughness={0.88} flatShading />
              </mesh>
              <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
                <coneGeometry args={[1.25, 2.1, 8]} />
                <meshStandardMaterial color="#15803d" roughness={0.88} flatShading />
              </mesh>
              <mesh position={[0, 5.3, 0]} castShadow>
                <coneGeometry args={[0.78, 1.6, 8]} />
                <meshStandardMaterial color="#16a34a" roughness={0.88} flatShading />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[0, 3.3, 0]} castShadow receiveShadow>
                <icosahedronGeometry args={[1.75, 1]} />
                <meshStandardMaterial color="#22c55e" roughness={0.88} flatShading />
              </mesh>
              <mesh position={[0.7, 2.9, 0.5]} castShadow>
                <icosahedronGeometry args={[1.1, 1]} />
                <meshStandardMaterial color="#16a34a" roughness={0.88} flatShading />
              </mesh>
              <mesh position={[-0.65, 3.0, -0.45]} castShadow>
                <icosahedronGeometry args={[1.05, 1]} />
                <meshStandardMaterial color="#4ade80" roughness={0.88} flatShading />
              </mesh>
            </>
          )}
        </group>
      ))}
    </>
  );
}

function CanyonContent() {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[280, 280]} />
        <meshStandardMaterial color="#eed9ba" roughness={0.96} />
      </mesh>
      <LaunchHelipad padColor="#57534e" />

      {CANYON_MESAS.map((m, idx) => (
        <group key={idx} position={[m.x, 0, m.z]}>
          <mesh position={[0, m.height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[m.width, m.height, m.depth]} />
            <meshStandardMaterial color={m.color} roughness={0.92} />
          </mesh>
          {/* Lighter sandstone stratum band */}
          <mesh position={[0, m.height * 0.65, 0]}>
            <boxGeometry args={[m.width + 0.12, m.height * 0.14, m.depth + 0.12]} />
            <meshStandardMaterial color="#e09f67" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </>
  );
}

const SKY_COLORS: Record<FlightEnvironmentId, string> = {
  arena: "#e8f1fb",
  mountains: "#dbeafe",
  city: "#e2edf8",
  forest: "#e3f3ea",
  canyon: "#f7ebd6",
};

export function FlightEnvironmentScene({
  environmentId,
  windSpeedMS,
}: {
  environmentId: FlightEnvironmentId;
  windSpeedMS: number;
}) {
  const isDark = useAppStore((s) => s.theme === "dark");
  const sky =
    environmentId === "arena" && isDark ? "#0b1120" : SKY_COLORS[environmentId];
  const fogNear = environmentId === "arena" ? 38 : 50;
  const fogFar = environmentId === "arena" ? 105 : 145;

  return (
    <>
      <color attach="background" args={[sky]} />
      <fog attach="fog" args={[sky, fogNear, fogFar]} />
      <ambientLight intensity={0.88} />
      <directionalLight
        position={[22, 34, 18]}
        intensity={1.25}
        castShadow
        shadow-mapSize={[1024, 1024]}
      />

      {environmentId === "arena" && <ArenaContent isDark={isDark} />}
      {environmentId === "mountains" && <MountainsContent />}
      {environmentId === "city" && <CityContent />}
      {environmentId === "forest" && <ForestContent />}
      {environmentId === "canyon" && <CanyonContent />}

      <WindArrows windSpeedMS={windSpeedMS} />
    </>
  );
}
