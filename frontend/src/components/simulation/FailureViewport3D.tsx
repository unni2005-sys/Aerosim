import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { GizmoHelper, GizmoViewport, Grid, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useAppStore } from "../../store/useAppStore";
import type { CameraPreset, DroneModel } from "../../types/drone";
import type {
  ArmStressField,
  FailureFrame,
  FailureSimulationPayload,
} from "../../types/simulation";
import { loadAndPrepareDroneModel, type PreparedDroneModel } from "../../utils/threeModelUtils";

export interface FailureViewportHandle {
  applyCameraPreset: (preset: CameraPreset) => void;
  captureScreenshot: () => string | null;
}

interface FailureViewport3DProps {
  simulation: FailureSimulationPayload;
  frameIndex: number;
  uploadedModel: DroneModel | null;
  showOriginalComparison: boolean;
  followDrone: boolean;
  deformExaggeration: number;
}

function stressToHex(stressMpa: number, yieldMpa: number): string {
  const ratio = Math.min(Math.max(stressMpa / Math.max(yieldMpa, 1), 0), 1.15);
  const c = new THREE.Color();
  if (ratio < 0.35) {
    c.lerpColors(new THREE.Color("#2563eb"), new THREE.Color("#22c55e"), ratio / 0.35);
  } else if (ratio < 0.7) {
    c.lerpColors(new THREE.Color("#22c55e"), new THREE.Color("#eab308"), (ratio - 0.35) / 0.35);
  } else if (ratio < 0.95) {
    c.lerpColors(new THREE.Color("#eab308"), new THREE.Color("#f97316"), (ratio - 0.7) / 0.25);
  } else {
    c.lerpColors(new THREE.Color("#f97316"), new THREE.Color("#ef4444"), Math.min(1, (ratio - 0.95) / 0.2));
  }
  return `#${c.getHexString()}`;
}

function ParametricQuadProxy({
  armLength,
  failedMotorIndex,
  motorThrusts,
  batteryWarning,
  payloadKg,
  maxPayloadKg,
  overloaded,
}: {
  armLength: number;
  failedMotorIndex?: number | null;
  motorThrusts?: number[];
  batteryWarning?: boolean;
  payloadKg?: number;
  maxPayloadKg?: number;
  overloaded?: boolean;
}) {
  const rotorAngles = [Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4, -Math.PI / 4];
  const rotorRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame((_, delta) => {
    rotorRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      if (failedMotorIndex === idx) return;
      mesh.rotation.y += delta * 24;
    });
  });

  const payloadScale = payloadKg !== undefined ? Math.min(2.2, 0.5 + payloadKg * 0.8) : 0;

  return (
    <group>
      {/* Central Hub */}
      <mesh>
        <boxGeometry args={[armLength * 0.45, 0.045, armLength * 0.45]} />
        <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.4} />
      </mesh>

      {/* Battery Pack */}
      <mesh position={[0, 0.042, 0]}>
        <boxGeometry args={[armLength * 0.34, 0.036, armLength * 0.2]} />
        <meshStandardMaterial
          color={batteryWarning ? "#ef4444" : "#22c55e"}
          emissive={batteryWarning ? "#dc2626" : "#000000"}
          emissiveIntensity={batteryWarning ? 0.75 : 0}
        />
      </mesh>

      {/* Optional Payload Block */}
      {payloadKg !== undefined && payloadKg > 0 && (
        <mesh position={[0, -0.055 * payloadScale, 0]}>
          <boxGeometry args={[0.07 * payloadScale, 0.05 * payloadScale, 0.07 * payloadScale]} />
          <meshStandardMaterial
            color={overloaded ? "#ef4444" : "#f59e0b"}
            emissive={overloaded ? "#991b1b" : "#000000"}
            emissiveIntensity={overloaded ? 0.6 : 0}
          />
        </mesh>
      )}

      {/* Arms + Motors + Thrust Vectors */}
      {rotorAngles.map((angle, idx) => {
        const mx = Math.cos(angle) * armLength;
        const mz = Math.sin(angle) * armLength;
        const isFailed = failedMotorIndex === idx;
        const thrust = motorThrusts?.[idx] ?? 5.5;
        const arrowLen = isFailed ? 0 : Math.min(0.45, Math.max(0.05, thrust * 0.018));

        return (
          <group key={idx}>
            <mesh
              position={[mx / 2, 0, mz / 2]}
              rotation={[0, -angle, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.011, 0.011, armLength, 10]} />
              <meshStandardMaterial color="#64748b" metalness={0.5} roughness={0.35} />
            </mesh>

            {/* Motor Pod */}
            <mesh position={[mx, 0.02, mz]}>
              <cylinderGeometry args={[0.022, 0.022, 0.035, 16]} />
              <meshStandardMaterial
                color={isFailed ? "#ef4444" : "#1e293b"}
                emissive={isFailed ? "#dc2626" : "#000000"}
                emissiveIntensity={isFailed ? 0.85 : 0}
              />
            </mesh>

            {/* Spinning Rotor Disc */}
            <mesh
              ref={(el) => {
                rotorRefs.current[idx] = el;
              }}
              position={[mx, 0.044, mz]}
            >
              <boxGeometry args={[armLength * 0.72, 0.004, 0.018]} />
              <meshStandardMaterial
                color={isFailed ? "#ef4444" : "#38bdf8"}
                transparent
                opacity={isFailed ? 0.45 : 0.85}
              />
            </mesh>

            {/* Thrust Indicator Cylinder */}
            {arrowLen > 0 && (
              <mesh position={[mx, 0.05 + arrowLen / 2, mz]}>
                <cylinderGeometry args={[0.004, 0.008, arrowLen, 8]} />
                <meshBasicMaterial color="#38bdf8" />
              </mesh>
            )}
          </group>
        );
      })}
      {maxPayloadKg !== undefined && null}
    </group>
  );
}

function StructuralStressArms({
  armsField,
  yieldMpa,
  fractured,
  criticalComponent,
  deformExaggeration,
  showOriginalComparison,
}: {
  armsField: ArmStressField[];
  yieldMpa: number;
  fractured: boolean;
  criticalComponent: string;
  deformExaggeration: number;
  showOriginalComparison: boolean;
}) {
  return (
    <group position={[0, 0.25, 0]}>
      {/* Central Hub */}
      <mesh>
        <boxGeometry args={[0.11, 0.035, 0.11]} />
        <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.45} />
      </mesh>

      {armsField.map((arm) => {
        const isCritical = arm.label === criticalComponent;
        const nodes = arm.nodes;
        const segments = [];

        for (let i = 0; i < nodes.length - 1; i += 1) {
          const n0 = nodes[i];
          const n1 = nodes[i + 1];
          const isOuterBroken = fractured && isCritical && i >= 2;
          const dropY = isOuterBroken ? -0.09 - (i - 2) * 0.015 : 0;

          const p0 = new THREE.Vector3(
            n0.x_m,
            n0.y_m + n0.deflection_y_m * deformExaggeration + dropY,
            n0.z_m
          );
          const p1 = new THREE.Vector3(
            n1.x_m,
            n1.y_m + n1.deflection_y_m * deformExaggeration + (isOuterBroken ? dropY - 0.015 : 0),
            n1.z_m
          );

          const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
          const dir = new THREE.Vector3().subVectors(p1, p0);
          const len = dir.length();
          const quat = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            dir.clone().normalize()
          );
          const avgStress = (n0.stress_mpa + n1.stress_mpa) / 2;
          const color = stressToHex(avgStress, yieldMpa);

          segments.push(
            <mesh key={i} position={mid} quaternion={quat}>
              <cylinderGeometry args={[0.013, 0.014, Math.max(len, 0.005), 12]} />
              <meshStandardMaterial
                color={color}
                emissive={isCritical && fractured ? "#7f1d1d" : "#000000"}
                emissiveIntensity={isCritical && fractured ? 0.4 : 0}
              />
            </mesh>
          );

          if (showOriginalComparison) {
            const o0 = new THREE.Vector3(n0.x_m, 0, n0.z_m);
            const o1 = new THREE.Vector3(n1.x_m, 0, n1.z_m);
            const oMid = new THREE.Vector3().addVectors(o0, o1).multiplyScalar(0.5);
            const oDir = new THREE.Vector3().subVectors(o1, o0);
            const oQuat = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              oDir.clone().normalize()
            );
            segments.push(
              <mesh key={`orig-${i}`} position={oMid} quaternion={oQuat}>
                <cylinderGeometry args={[0.011, 0.011, Math.max(oDir.length(), 0.005), 8]} />
                <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.35} />
              </mesh>
            );
          }
        }

        const lastNode = nodes[nodes.length - 1];
        const tipDrop = fractured && isCritical ? -0.18 : 0;
        const tipPos = new THREE.Vector3(
          lastNode.x_m,
          lastNode.y_m + lastNode.deflection_y_m * deformExaggeration + tipDrop,
          lastNode.z_m
        );

        // Fracture marker ring near root stress peak (node index 2)
        const fracNode = nodes[Math.min(2, nodes.length - 1)];

        return (
          <group key={arm.arm_index}>
            {segments}
            {/* Motor Pod at tip */}
            <mesh position={[tipPos.x, tipPos.y + 0.018, tipPos.z]}>
              <cylinderGeometry args={[0.02, 0.02, 0.032, 14]} />
              <meshStandardMaterial color={isCritical && fractured ? "#ef4444" : "#1e293b"} />
            </mesh>
            {/* Applied tip load arrow */}
            <mesh position={[tipPos.x, tipPos.y + 0.075, tipPos.z]}>
              <cylinderGeometry args={[0.004, 0.009, 0.07, 8]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
            {/* Fracture Indicator Ring */}
            {fractured && isCritical && (
              <mesh
                position={[
                  fracNode.x_m,
                  fracNode.y_m + fracNode.deflection_y_m * deformExaggeration,
                  fracNode.z_m,
                ]}
                rotation={[0, -arm.angle_rad, Math.PI / 2]}
              >
                <torusGeometry args={[0.028, 0.004, 10, 24]} />
                <meshBasicMaterial color="#ef4444" />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

function WindVectorsOverlay({ windSpeed }: { windSpeed: number }) {
  const arrowOffsets = [-0.6, -0.2, 0.2, 0.6];
  const color = windSpeed > 14 ? "#ef4444" : windSpeed > 9 ? "#f59e0b" : "#38bdf8";
  const len = Math.min(1.1, Math.max(0.25, windSpeed * 0.05));

  return (
    <group position={[-1.2, 2.5, 0]}>
      {arrowOffsets.map((zOff, idx) => (
        <group key={idx} position={[0, (idx % 2) * 0.25 - 0.12, zOff]}>
          <mesh rotation={[0, 0, -Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, len, 8]} />
            <meshBasicMaterial color={color} transparent opacity={0.75} />
          </mesh>
          <mesh position={[len / 2 + 0.04, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.032, 0.09, 8]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function FailureScene({
  simulation,
  frameIndex,
  uploadedModel,
  showOriginalComparison,
  followDrone,
  deformExaggeration,
  cameraCommand,
}: FailureViewport3DProps & {
  cameraCommand: { preset: CameraPreset; seq: number } | null;
}) {
  const { camera } = useThree();
  const isDark = useAppStore((s) => s.theme === "dark");
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [preparedModel, setPreparedModel] = useState<PreparedDroneModel | null>(null);

  const frames = simulation.frames;
  const frame: FailureFrame = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))] ?? {
    time_s: 0,
  };

  // Load actual uploaded 3D mesh if present
  useEffect(() => {
    if (!uploadedModel) {
      setPreparedModel(null);
      return;
    }
    let cancelled = false;
    loadAndPrepareDroneModel(uploadedModel, false)
      .then((prepared) => {
        if (!cancelled) setPreparedModel(prepared);
      })
      .catch(() => {
        if (!cancelled) setPreparedModel(null);
      });
    return () => {
      cancelled = true;
    };
  }, [uploadedModel]);

  const ghostMesh = useMemo(() => {
    if (!preparedModel) return null;
    const clone = preparedModel.root.clone();
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = new THREE.MeshBasicMaterial({
          color: "#38bdf8",
          wireframe: true,
          transparent: true,
          opacity: 0.22,
        });
      }
    });
    return clone;
  }, [preparedModel]);

  const isStructural = simulation.scenario_code === "FAILURE_A";

  useFrame((_, delta) => {
    if (isStructural || !preparedModel) return;
    const dt = Math.min(delta, 0.05);
    const failedIdx = frame.failed_motor_index;

    preparedModel.propellerMeshes.forEach((prop, idx) => {
      const isFailed = failedIdx === idx;
      if (!isFailed) {
        const dir = idx % 2 === 0 ? 1 : -1;
        prop.rotation.y += dt * 26 * dir;
      }
      if (prop.material instanceof THREE.MeshStandardMaterial) {
        prop.material.emissive.set(isFailed ? "#dc2626" : "#000000");
        prop.material.emissiveIntensity = isFailed ? 0.5 : 0;
      }
    });

    preparedModel.motorMeshes.forEach((motor, idx) => {
      const isFailed = failedIdx === idx;
      if (motor.material instanceof THREE.MeshStandardMaterial) {
        motor.material.emissive.set(isFailed ? "#dc2626" : "#000000");
        motor.material.emissiveIntensity = isFailed ? 0.45 : 0;
      }
    });
  });
  const armLength = simulation.thresholds.arm_length_m ?? 0.25;
  const yieldMpa = simulation.thresholds.yield_strength_mpa ?? 450;

  // Drone 3D world pose (Y-up Three.js coordinates: [x_m, z_m (alt), y_m])
  const dronePos: [number, number, number] = isStructural
    ? [0, 0.25, 0]
    : [frame.x_m ?? 0, Math.max(0.05, frame.z_m ?? 2.0), frame.y_m ?? 0];

  const droneRot: [number, number, number] = isStructural
    ? [0, 0, 0]
    : [
        THREE.MathUtils.degToRad(frame.roll_deg ?? 0),
        THREE.MathUtils.degToRad(frame.yaw_deg ?? 0),
        THREE.MathUtils.degToRad(-(frame.pitch_deg ?? 0)),
      ];

  // Flight trajectory polyline
  const trailPoints = useMemo(() => {
    if (isStructural) return [];
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= Math.min(frameIndex, frames.length - 1); i += 1) {
      const f = frames[i];
      pts.push([f.x_m ?? 0, Math.max(0.05, f.z_m ?? 2.0), f.y_m ?? 0]);
    }
    return pts;
  }, [isStructural, frameIndex, frames]);

  // Camera framing on scenario change or preset click
  const applyCam = useCallback(
    (preset: CameraPreset, targetVec: THREE.Vector3) => {
      const dist = isStructural ? Math.max(armLength * 4.5, 0.9) : 3.2;
      switch (preset) {
        case "front":
          camera.position.set(targetVec.x, targetVec.y + 0.3, targetVec.z + dist);
          break;
        case "side":
          camera.position.set(targetVec.x + dist, targetVec.y + 0.3, targetVec.z);
          break;
        case "top":
          camera.position.set(targetVec.x, targetVec.y + dist, targetVec.z + 0.01);
          break;
        case "isometric":
        default:
          camera.position.set(targetVec.x + dist * 0.75, targetVec.y + dist * 0.55, targetVec.z + dist * 0.75);
          break;
      }
      camera.updateProjectionMatrix();
      if (controlsRef.current) {
        controlsRef.current.target.copy(targetVec);
        controlsRef.current.update();
      }
    },
    [camera, isStructural, armLength]
  );

  useEffect(() => {
    const t = new THREE.Vector3(dronePos[0], dronePos[1], dronePos[2]);
    applyCam("isometric", t);
  }, [simulation.scenario_code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cameraCommand) return;
    applyCam(cameraCommand.preset, new THREE.Vector3(dronePos[0], dronePos[1], dronePos[2]));
  }, [cameraCommand]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (followDrone && controlsRef.current) {
      controlsRef.current.target.set(dronePos[0], dronePos[1], dronePos[2]);
      controlsRef.current.update();
    }
  }, [followDrone, dronePos]);

  return (
    <>
      <color attach="background" args={[isDark ? "#0b1120" : "#f1f5f9"]} />
      <ambientLight intensity={isDark ? 0.95 : 0.85} />
      <directionalLight position={[6, 10, 6]} intensity={1.15} castShadow />
      <directionalLight position={[-4, 4, -5]} intensity={0.5} />

      <Grid
        args={[14, 14]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor={isDark ? "#1e293b" : "#cbd5e1"}
        sectionSize={2}
        sectionThickness={1}
        sectionColor={isDark ? "#334155" : "#94a3b8"}
        fadeDistance={18}
        position={[0, 0, 0]}
      />
      <axesHelper args={[0.8]} />
      <GizmoHelper alignment="bottom-right" margin={[56, 56]}>
        <GizmoViewport
          axisColors={["#ef4444", "#16a34a", "#2563eb"]}
          labelColor={isDark ? "#e2e8f0" : "#0f172a"}
        />
      </GizmoHelper>

      {/* Structural Stress & Deformation Visualization (FAILURE A) */}
      {isStructural && frame.arms_field && (
        <>
          <StructuralStressArms
            armsField={frame.arms_field}
            yieldMpa={yieldMpa}
            fractured={Boolean(frame.fractured)}
            criticalComponent={simulation.critical_component}
            deformExaggeration={deformExaggeration}
            showOriginalComparison={showOriginalComparison}
          />
          {showOriginalComparison && ghostMesh && (
            <primitive object={ghostMesh} position={[0, 0.25, 0]} />
          )}
        </>
      )}

      {/* Flight & Overload Dynamics Visualization (FAILURE B, C, D, E) */}
      {!isStructural && (
        <>
          <group position={dronePos} rotation={droneRot}>
            {preparedModel ? (
              <primitive object={preparedModel.root} />
            ) : (
              <ParametricQuadProxy
                armLength={armLength}
                failedMotorIndex={frame.failed_motor_index}
                motorThrusts={frame.motor_thrusts_n}
                batteryWarning={frame.low_voltage_warning}
                payloadKg={frame.payload_kg}
                maxPayloadKg={simulation.thresholds.max_operating_payload_kg}
                overloaded={frame.overloaded}
              />
            )}

            {/* Overlay structural stress tubes underneath on Payload Overload (FAILURE E) */}
            {simulation.scenario_code === "FAILURE_E" && frame.arms_field && (
              <group position={[0, -0.27, 0]}>
                <StructuralStressArms
                  armsField={frame.arms_field}
                  yieldMpa={simulation.thresholds.allowable_stress_mpa ?? 250}
                  fractured={false}
                  criticalComponent={simulation.critical_component}
                  deformExaggeration={deformExaggeration}
                  showOriginalComparison={false}
                />
              </group>
            )}
          </group>

          {trailPoints.length >= 2 && (
            <Line
              points={trailPoints}
              color={
                frame.stability_lost || frame.low_voltage_warning || frame.overloaded
                  ? "#ef4444"
                  : "#38bdf8"
              }
              lineWidth={2}
            />
          )}

          {simulation.scenario_code === "FAILURE_C" && frame.wind_speed_m_s !== undefined && (
            <WindVectorsOverlay windSpeed={frame.wind_speed_m_s} />
          )}
        </>
      )}

      <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} />
    </>
  );
}

export const FailureViewport3D = forwardRef<FailureViewportHandle, FailureViewport3DProps>(
  function FailureViewport3D(props, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [cameraCommand, setCameraCommand] = useState<{ preset: CameraPreset; seq: number } | null>(
      null
    );
    const seqRef = useRef(0);

    useImperativeHandle(
      ref,
      () => ({
        applyCameraPreset: (preset: CameraPreset) => {
          seqRef.current += 1;
          setCameraCommand({ preset, seq: seqRef.current });
        },
        captureScreenshot: () => {
          const canvas = canvasRef.current;
          if (!canvas) return null;
          try {
            return canvas.toDataURL("image/png");
          } catch {
            return null;
          }
        },
      }),
      []
    );

    return (
      <div className="relative h-full w-full bg-slate-100">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          onCreated={({ gl }) => {
            canvasRef.current = gl.domElement;
          }}
        >
          <FailureScene {...props} cameraCommand={cameraCommand} />
        </Canvas>
      </div>
    );
  }
);
