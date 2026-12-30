import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  FlightEnvironmentScene,
  getEnvironmentObstacles,
  type FlightEnvironmentId,
} from "./FlightEnvironments";
import {
  loadAndPrepareDroneModel,
  type PreparedDroneModel,
} from "../../utils/threeModelUtils";
import type { DroneModel } from "../../types/drone";
import type { DroneConfiguration } from "../../types/parameters";

export type FlightCameraMode = "chase" | "orbit" | "fpv";

export interface LiveFlightTelemetry {
  altitudeM: number;
  speedMS: number;
  verticalSpeedMS: number;
  headingDeg: number;
  rollDeg: number;
  pitchDeg: number;
  throttlePct: number;
  totalThrustN: number;
  weightN: number;
  batteryPct: number;
  voltageV: number;
  crashed: boolean;
  crashReason: string | null;
  airborne: boolean;
  lowBattery: boolean;
  overloaded: boolean;
  activeKeys: string[];
  distanceFromPadM: number;
}

export interface ManualFlightHandle {
  resetDrone: () => void;
}

interface ManualFlightViewportProps {
  config: DroneConfiguration;
  uploadedModel: DroneModel | null;
  environmentId: FlightEnvironmentId;
  cameraMode: FlightCameraMode;
  windSpeedMS: number;
  extraPayloadKg: number;
  failedMotorIndex: number | null;
  batteryDrainMultiplier: number;
  onTelemetry: (t: LiveFlightTelemetry) => void;
}

const GRAVITY = 9.80665;

function ParametricFlyer({
  armLength,
  throttle,
  failedMotorIndex,
  crashed,
}: {
  armLength: number;
  throttle: number;
  failedMotorIndex: number | null;
  crashed: boolean;
}) {
  // Orient front rotors at -Z (forward)
  const rotorAngles = [-Math.PI / 4, (-3 * Math.PI) / 4, (3 * Math.PI) / 4, Math.PI / 4];
  const rotorRefs = useRef<Array<THREE.Group | null>>([]);

  useFrame((_, delta) => {
    const spinRate = crashed ? 0 : 14 + throttle * 34;
    rotorRefs.current.forEach((grp, idx) => {
      if (!grp || failedMotorIndex === idx) return;
      grp.rotation.y += delta * spinRate * (idx % 2 === 0 ? 1 : -1);
    });
  });

  const visualArm = Math.min(Math.max(armLength, 0.18), 0.55);
  const skidX = visualArm * 0.36;
  const bladeLen = visualArm * 0.86;

  return (
    <group position={[0, 0.03, 0]}>
      {/* Carbon Center Chassis */}
      <mesh castShadow>
        <cylinderGeometry args={[visualArm * 0.34, visualArm * 0.36, 0.028, 8]} />
        <meshStandardMaterial color="#1e293b" metalness={0.4} roughness={0.4} />
      </mesh>
      {/* Sleek Cobalt Canopy Dome */}
      <mesh position={[0, 0.024, 0]} scale={[0.92, 0.45, 1.3]} castShadow>
        <sphereGeometry args={[visualArm * 0.28, 16, 12]} />
        <meshStandardMaterial color="#2563eb" metalness={0.3} roughness={0.3} />
      </mesh>
      {/* Front Nose Optical Visor LED (-Z) */}
      <mesh position={[0, 0.01, -visualArm * 0.33]}>
        <boxGeometry args={[visualArm * 0.28, 0.014, 0.022]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.75} />
      </mesh>
      {/* Smart LiPo Battery */}
      <mesh position={[0, 0.044, visualArm * 0.12]} castShadow>
        <boxGeometry args={[visualArm * 0.28, 0.032, visualArm * 0.44]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} />
      </mesh>
      {/* Forward Gimbal Camera Pod */}
      <group position={[0, -0.032, -visualArm * 0.2]}>
        <mesh>
          <sphereGeometry args={[0.022, 14, 12]} />
          <meshStandardMaterial color="#0f172a" metalness={0.3} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.011, 0.011, 0.01, 14]} />
          <meshStandardMaterial color="#38bdf8" metalness={0.6} roughness={0.15} />
        </mesh>
      </group>
      {/* Landing Skids */}
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <mesh position={[sx * skidX, -0.075, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.006, 0.006, visualArm * 0.9, 10]} />
            <meshStandardMaterial color="#334155" metalness={0.3} roughness={0.45} />
          </mesh>
          {[-0.25, 0.25].map((lz) => (
            <mesh
              key={lz}
              position={[sx * skidX * 0.78, -0.038, lz * visualArm]}
              rotation={[0, 0, sx * 0.35]}
              castShadow
            >
              <cylinderGeometry args={[0.0055, 0.0055, 0.08, 8]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
          ))}
        </group>
      ))}

      {rotorAngles.map((angle, idx) => {
        const mx = Math.cos(angle) * visualArm;
        const mz = Math.sin(angle) * visualArm;
        const isFront = mz < 0;
        const isFailed = failedMotorIndex === idx;
        return (
          <group key={idx}>
            <mesh position={[mx / 2, 0, mz / 2]} rotation={[0, -angle, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.01, 0.01, visualArm * 0.92, 10]} />
              <meshStandardMaterial color="#334155" metalness={0.35} roughness={0.4} />
            </mesh>
            {/* Motor Pod & LED */}
            <mesh position={[mx, 0.002, mz]} castShadow>
              <cylinderGeometry args={[0.024, 0.022, 0.015, 16]} />
              <meshStandardMaterial color="#2563eb" roughness={0.4} />
            </mesh>
            <mesh position={[mx, -0.008, mz]}>
              <cylinderGeometry args={[0.013, 0.013, 0.005, 12]} />
              <meshStandardMaterial
                color={isFront ? "#10b981" : "#ef4444"}
                emissive={isFront ? "#10b981" : "#ef4444"}
                emissiveIntensity={0.6}
              />
            </mesh>
            {/* Copper Winding & Brushed Bell */}
            <mesh position={[mx, 0.016, mz]} castShadow>
              <cylinderGeometry args={[0.019, 0.019, 0.014, 16]} />
              <meshStandardMaterial color={isFailed ? "#dc2626" : "#d97706"} metalness={0.65} roughness={0.3} />
            </mesh>
            <mesh position={[mx, 0.027, mz]} castShadow>
              <cylinderGeometry args={[0.021, 0.021, 0.012, 16]} />
              <meshStandardMaterial
                color={isFailed ? "#dc2626" : "#cbd5e1"}
                emissive={isFailed ? "#ef4444" : "#000000"}
                emissiveIntensity={isFailed ? 0.8 : 0}
                metalness={0.6}
                roughness={0.3}
              />
            </mesh>
            {/* Swept Propeller with Spinner & Colored Tips */}
            <group
              ref={(el) => {
                rotorRefs.current[idx] = el;
              }}
              position={[mx, 0.041, mz]}
            >
              <mesh>
                <coneGeometry args={[0.009, 0.014, 12]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.65} roughness={0.25} />
              </mesh>
              <mesh rotation={[0.14, 0, 0]}>
                <boxGeometry args={[bladeLen * 0.78, 0.0035, 0.022]} />
                <meshStandardMaterial color={isFailed ? "#ef4444" : "#1e293b"} roughness={0.4} />
              </mesh>
              {[-1, 1].map((side) => (
                <mesh key={side} position={[side * bladeLen * 0.44, 0, 0]} rotation={[0.14, 0, 0]}>
                  <boxGeometry args={[bladeLen * 0.16, 0.003, 0.017]} />
                  <meshStandardMaterial
                    color={isFailed ? "#ef4444" : isFront ? "#f97316" : "#38bdf8"}
                    roughness={0.35}
                  />
                </mesh>
              ))}
            </group>
          </group>
        );
      })}
    </group>
  );
}

function FlightScene({
  config,
  uploadedModel,
  environmentId,
  cameraMode,
  windSpeedMS,
  extraPayloadKg,
  failedMotorIndex,
  batteryDrainMultiplier,
  resetSeq,
  onTelemetry,
}: ManualFlightViewportProps & { resetSeq: number }) {
  const { camera } = useThree();
  const droneRef = useRef<THREE.Group | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const [preparedModel, setPreparedModel] = useState<PreparedDroneModel | null>(null);
  const [trail, setTrail] = useState<Array<[number, number, number]>>([]);
  const trailCounter = useRef(0);
  const hudTimer = useRef(0);

  // Extract physical parameters from user's DroneConfiguration
  const gen = config.general_params ?? {};
  const motors = config.motor_params ?? [];
  const bat = config.battery_params ?? {};

  const baseMassKg = Number(gen.total_mass_kg ?? 2.2);
  const armLengthM = Number(gen.arm_length_m ?? 0.25);
  const dims = gen.overall_dimensions_m ?? [0.55, 0.55, 0.18];
  const dragArea = Math.max(dims[0], dims[1]) * dims[2] * 0.5 * 1.1;

  const totalPeakThrustN =
    motors.length > 0
      ? motors.reduce((acc, m) => acc + Number(m.max_thrust_n ?? 15), 0)
      : 60;
  const maxContThrustN = totalPeakThrustN * 0.85;
  const ratedHoverPowerW =
    motors.length > 0
      ? motors.reduce((acc, m) => acc + Number(m.power_rating_w ?? 350), 0) * 0.35
      : 280;

  const vNom = Number(bat.nominal_voltage_v ?? 14.8);
  const vMax = Number(bat.max_voltage_v ?? vNom * 1.135);
  const vMin = Number(bat.min_operating_voltage_v ?? vNom * 0.88);
  const capAh = Number(bat.capacity_mah ?? 5200) / 1000;
  const rInt = Number(bat.internal_resistance_ohm ?? 0.018);

  const obstacles = useMemo(() => getEnvironmentObstacles(environmentId), [environmentId]);
  const droneRadius = THREE.MathUtils.clamp(armLengthM * 1.1, 0.25, 0.55);

  // Mutable 60Hz simulation state
  const stateRef = useRef({
    pos: new THREE.Vector3(0, 0.06, 0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    pitch: 0,
    roll: 0,
    yawRate: 0,
    pitchRate: 0,
    rollRate: 0,
    targetAlt: 0.06,
    throttle: 0,
    soc: 1.0,
    voltage: vMax,
    crashed: false,
    crashReason: null as string | null,
  });

  // Load actual uploaded or built-in 3D model with centered propeller pivots
  useEffect(() => {
    if (!uploadedModel) {
      setPreparedModel(null);
      return;
    }
    let cancelled = false;
    loadAndPrepareDroneModel(uploadedModel, true)
      .then((prep) => {
        if (!cancelled) setPreparedModel(prep);
      })
      .catch(() => {
        if (!cancelled) setPreparedModel(null);
      });
    return () => {
      cancelled = true;
    };
  }, [uploadedModel]);

  const resetState = () => {
    stateRef.current = {
      pos: new THREE.Vector3(0, 0.06, 0),
      vel: new THREE.Vector3(0, 0, 0),
      yaw: 0,
      pitch: 0,
      roll: 0,
      yawRate: 0,
      pitchRate: 0,
      rollRate: 0,
      targetAlt: 0.06,
      throttle: 0,
      soc: 1.0,
      voltage: vMax,
      crashed: false,
      crashReason: null,
    };
    setTrail([]);
  };

  useEffect(() => {
    resetState();
  }, [resetSeq, environmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const code = e.code;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        e.preventDefault();
      }
      if (code === "KeyR") {
        resetState();
        return;
      }
      keysRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const camTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.04);
    const s = stateRef.current;
    const keys = keysRef.current;

    const totalMass = Math.max(0.2, baseMassKg + extraPayloadKg);
    const weightN = totalMass * GRAVITY;

    // Input mapping
    const climbUp = keys.has("Space") || keys.has("ArrowUp");
    const climbDown = keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("ArrowDown");
    const pitchFwd = keys.has("KeyW");
    const pitchBack = keys.has("KeyS");
    const rollLeft = keys.has("KeyA");
    const rollRight = keys.has("KeyD");
    const yawLeft = keys.has("KeyQ") || keys.has("ArrowLeft");
    const yawRight = keys.has("KeyE") || keys.has("ArrowRight");
    const brakeHold = keys.has("KeyB");

    if (!s.crashed) {
      // Target altitude changes via Space / Shift
      if (climbUp) {
        s.targetAlt = Math.min(35.0, Math.max(s.pos.y, s.targetAlt) + 4.5 * dt);
      } else if (climbDown) {
        s.targetAlt = Math.max(0.06, s.targetAlt - 3.8 * dt);
      }

      const airborne = s.pos.y > 0.1 || s.targetAlt > 0.12;

      // Desired attitude commands (max ~28 deg tilt)
      const maxTilt = 0.48;
      let pitchCmd = 0;
      let rollCmd = 0;

      if (airborne) {
        if (pitchFwd) pitchCmd -= maxTilt;
        if (pitchBack) pitchCmd += maxTilt;
        if (rollLeft) rollCmd += maxTilt;
        if (rollRight) rollCmd -= maxTilt;

        if (brakeHold && !pitchFwd && !pitchBack && !rollLeft && !rollRight) {
          // Active velocity damping brake converted to body pitch/roll
          const fwd = new THREE.Vector3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
          const right = new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw));
          const vFwd = s.vel.dot(fwd);
          const vRight = s.vel.dot(right);
          pitchCmd = THREE.MathUtils.clamp(vFwd * 0.18, -maxTilt, maxTilt);
          rollCmd = THREE.MathUtils.clamp(vRight * 0.18, -maxTilt, maxTilt);
        }
      }

      // Yaw control
      const yawCmdRate = (yawLeft ? 1.8 : 0) - (yawRight ? 1.8 : 0);
      s.yawRate = THREE.MathUtils.lerp(s.yawRate, yawCmdRate, Math.min(1, dt * 8));
      s.yaw += s.yawRate * dt;

      // Motor failure injects strong uncompensated roll/pitch torque + 25% thrust loss
      const motorCount = Math.max(4, motors.length || 4);
      const motorHealth = failedMotorIndex !== null ? (motorCount - 1) / motorCount : 1.0;

      // Battery discharge & voltage sag
      const vOcv = s.soc > 0 ? vMin * 0.88 + (vMax - vMin * 0.88) * (0.15 + 0.85 * Math.pow(s.soc, 0.7)) : 0;
      const powerDrawW = airborne ? ratedHoverPowerW * Math.pow(Math.max(0.25, s.throttle * 1.8), 1.4) : 12;
      const currentA = vOcv > 1 ? powerDrawW / vOcv : 0;
      s.voltage = Math.max(0, vOcv - currentA * rInt);
      if (airborne && s.soc > 0) {
        const dAh = (currentA * dt * batteryDrainMultiplier) / 3600;
        s.soc = Math.max(0, s.soc - dAh / Math.max(capAh, 0.2));
      }

      const voltageThrustScale = s.soc > 0.01 ? Math.min(1.05, Math.pow(Math.max(0, s.voltage / vNom), 1.4)) : 0;
      const maxAvailThrust = maxContThrustN * motorHealth * voltageThrustScale;

      // Attitude dynamics
      if (failedMotorIndex !== null && airborne) {
        // Asymmetric torque spinout from lost rotor
        const failSignX = failedMotorIndex % 2 === 0 ? 1 : -1;
        const failSignZ = failedMotorIndex < 2 ? -1 : 1;
        s.rollRate += failSignX * 5.2 * dt;
        s.pitchRate += failSignZ * 3.8 * dt;
        s.yawRate += 2.2 * dt;
        s.roll += s.rollRate * dt;
        s.pitch += s.pitchRate * dt;
      } else {
        const kpAtt = 28.0;
        const kdAtt = 9.0;
        s.pitchRate += (kpAtt * (pitchCmd - s.pitch) - kdAtt * s.pitchRate) * dt;
        s.rollRate += (kpAtt * (rollCmd - s.roll) - kdAtt * s.rollRate) * dt;
        s.pitch += s.pitchRate * dt;
        s.roll += s.rollRate * dt;
      }

      // Altitude-hold thrust demand
      let thrustCmdN = 0;
      if (airborne) {
        const altErr = s.targetAlt - s.pos.y;
        const tiltComp = 1.0 / Math.max(0.4, Math.cos(s.pitch) * Math.cos(s.roll));
        thrustCmdN = (weightN + 14.0 * totalMass * altErr - 7.5 * totalMass * s.vel.y) * tiltComp;
        if (climbUp) thrustCmdN = Math.max(thrustCmdN, weightN * 1.25);
      }

      const actualThrustN = THREE.MathUtils.clamp(thrustCmdN, 0, maxAvailThrust);
      s.throttle = maxAvailThrust > 0 ? actualThrustN / maxContThrustN : 0;

      // World thrust vector from drone orientation
      const thrustVec = new THREE.Vector3(0, actualThrustN, 0).applyEuler(
        new THREE.Euler(s.pitch, s.yaw, s.roll, "YXZ")
      );

      // Aerodynamic drag from relative wind (+X wind vector)
      const windVec = new THREE.Vector3(windSpeedMS, 0, 0);
      const relAir = windVec.clone().sub(s.vel);
      const relSpeed = relAir.length();
      const dragForce = relAir.multiplyScalar(0.5 * 1.225 * dragArea * relSpeed);

      // Gentle airframe damping
      const dampForce = s.vel.clone().multiplyScalar(-0.35 * totalMass);

      const netForce = new THREE.Vector3(
        thrustVec.x + dragForce.x + dampForce.x,
        thrustVec.y - weightN + dragForce.y + dampForce.y,
        thrustVec.z + dragForce.z + dampForce.z
      );

      const accel = netForce.divideScalar(totalMass);
      s.vel.addScaledVector(accel, dt);
      s.pos.addScaledVector(s.vel, dt);

      // Keep inside arena bounds
      s.pos.x = THREE.MathUtils.clamp(s.pos.x, -65, 65);
      s.pos.z = THREE.MathUtils.clamp(s.pos.z, -65, 65);
      s.pos.y = Math.min(45, s.pos.y);

      // Obstacle & rooftop surface collisions
      let surfaceY = 0.06;
      for (const obs of obstacles) {
        if (obs.kind === "box") {
          const dx = s.pos.x - obs.x;
          const dz = s.pos.z - obs.z;
          const halfW = obs.width / 2 + droneRadius;
          const halfD = obs.depth / 2 + droneRadius;
          if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
            if (obs.landableTop && s.pos.y >= obs.height - 0.14) {
              surfaceY = Math.max(surfaceY, obs.height + 0.06);
            } else if (s.pos.y < obs.height) {
              const horizSpeed = Math.hypot(s.vel.x, s.vel.z);
              const penX = halfW - Math.abs(dx);
              const penZ = halfD - Math.abs(dz);
              if (penX < penZ) {
                s.pos.x = obs.x + Math.sign(dx || 1) * (halfW + 0.02);
                s.vel.x *= -0.25;
              } else {
                s.pos.z = obs.z + Math.sign(dz || 1) * (halfD + 0.02);
                s.vel.z *= -0.25;
              }
              if (horizSpeed > 3.5) {
                s.crashed = true;
                s.crashReason = `Hit ${obs.label.toLowerCase()}`;
                s.vel.set(0, 0, 0);
                s.throttle = 0;
                break;
              }
            }
          }
        } else {
          if (s.pos.y < obs.height) {
            const effRadius = obs.taperTop
              ? obs.radius * Math.max(0.15, 1 - s.pos.y / obs.height)
              : obs.radius;
            const dx = s.pos.x - obs.x;
            const dz = s.pos.z - obs.z;
            const dist = Math.hypot(dx, dz);
            if (dist < effRadius + droneRadius) {
              const horizSpeed = Math.hypot(s.vel.x, s.vel.z);
              const nx = dist > 0.001 ? dx / dist : 1;
              const nz = dist > 0.001 ? dz / dist : 0;
              s.pos.x = obs.x + nx * (effRadius + droneRadius + 0.02);
              s.pos.z = obs.z + nz * (effRadius + droneRadius + 0.02);
              const vn = s.vel.x * nx + s.vel.z * nz;
              if (vn < 0) {
                s.vel.x -= 1.25 * vn * nx;
                s.vel.z -= 1.25 * vn * nz;
              }
              if (horizSpeed > 3.5) {
                s.crashed = true;
                s.crashReason = `Hit ${obs.label.toLowerCase()}`;
                s.vel.set(0, 0, 0);
                s.throttle = 0;
                break;
              }
            }
          }
        }
      }

      // Ground / rooftop contact & crash check
      if (!s.crashed && s.pos.y <= surfaceY) {
        const hardImpact = s.vel.y < -4.8 || Math.abs(s.roll) > 0.85 || Math.abs(s.pitch) > 0.85;
        s.pos.y = surfaceY;
        if (hardImpact) {
          s.crashed = true;
          s.crashReason = "Hard landing";
          s.vel.set(0, 0, 0);
          s.throttle = 0;
        } else {
          s.vel.y = Math.max(0, s.vel.y);
          s.vel.x *= 0.85;
          s.vel.z *= 0.85;
          if (!climbUp) {
            s.pitch *= 0.8;
            s.roll *= 0.8;
          }
        }
      }
    }

    // Apply transform to 3D drone group
    if (droneRef.current) {
      droneRef.current.position.copy(s.pos);
      droneRef.current.rotation.order = "YXZ";
      droneRef.current.rotation.set(s.pitch, s.yaw, s.roll);
    }

    // Spin uploaded/built-in propeller meshes when flying (stopped if crashed or motor cut)
    if (preparedModel) {
      const isSpinning = !s.crashed && (s.pos.y > 0.09 || s.throttle > 0.03);
      const spinRate = isSpinning ? 14 + s.throttle * 34 : 0;
      preparedModel.propellerMeshes.forEach((prop, idx) => {
        const isCut = failedMotorIndex === idx;
        if (spinRate > 0 && !isCut) {
          prop.rotation.y += dt * spinRate * (idx % 2 === 0 ? 1 : -1);
        }
        const mat = prop.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.emissive.set(isCut ? "#dc2626" : "#000000");
          mat.emissiveIntensity = isCut ? 0.75 : 0;
        }
      });
      preparedModel.motorMeshes.forEach((mot, idx) => {
        const isCut = failedMotorIndex === idx;
        const mat = mot.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.emissive.set(isCut ? "#dc2626" : "#000000");
          mat.emissiveIntensity = isCut ? 0.85 : 0;
        }
      });
    }

    // Camera tracking
    if (cameraMode === "chase") {
      const behind = new THREE.Vector3(Math.sin(s.yaw) * 3.4, 1.35, Math.cos(s.yaw) * 3.4);
      const desiredCam = s.pos.clone().add(behind);
      desiredCam.y = Math.max(0.45, desiredCam.y);
      camera.position.lerp(desiredCam, Math.min(1, dt * 6.5));
      camTarget.set(s.pos.x, s.pos.y + 0.15, s.pos.z);
      camera.lookAt(camTarget);
    } else if (cameraMode === "fpv") {
      const eyeOffset = new THREE.Vector3(0, 0.12, -0.2).applyEuler(
        new THREE.Euler(s.pitch, s.yaw, s.roll, "YXZ")
      );
      const lookFwd = new THREE.Vector3(0, 0.0, -6.0).applyEuler(
        new THREE.Euler(s.pitch, s.yaw, s.roll, "YXZ")
      );
      camera.position.copy(s.pos).add(eyeOffset);
      camera.lookAt(s.pos.clone().add(lookFwd));
    }

    // Update trail every ~6 frames
    trailCounter.current += 1;
    if (trailCounter.current % 6 === 0 && s.pos.y > 0.12) {
      setTrail((prev) => [...prev.slice(-90), [s.pos.x, s.pos.y, s.pos.z]]);
    }

    // Emit HUD telemetry at ~12 Hz
    hudTimer.current += dt;
    if (hudTimer.current >= 0.08) {
      hudTimer.current = 0;
      onTelemetry({
        altitudeM: Math.max(0, s.pos.y - 0.06),
        speedMS: Math.hypot(s.vel.x, s.vel.z),
        verticalSpeedMS: s.vel.y,
        headingDeg: ((THREE.MathUtils.radToDeg(-s.yaw) % 360) + 360) % 360,
        rollDeg: THREE.MathUtils.radToDeg(s.roll),
        pitchDeg: THREE.MathUtils.radToDeg(s.pitch),
        throttlePct: Math.min(100, Math.round(s.throttle * 100)),
        totalThrustN: s.throttle * maxContThrustN,
        weightN,
        batteryPct: Math.round(s.soc * 100),
        voltageV: s.voltage,
        crashed: s.crashed,
        crashReason: s.crashReason,
        airborne: s.pos.y > 0.12,
        lowBattery: s.voltage <= vMin,
        overloaded: weightN > maxContThrustN * 0.92,
        activeKeys: Array.from(keys),
        distanceFromPadM: Math.hypot(s.pos.x, s.pos.z),
      });
    }
  });

  return (
    <>
      <FlightEnvironmentScene environmentId={environmentId} windSpeedMS={windSpeedMS} />

      <group ref={droneRef} position={[0, 0.06, 0]}>
        {preparedModel ? (
          <primitive object={preparedModel.root} />
        ) : (
          <ParametricFlyer
            armLength={armLengthM}
            throttle={stateRef.current.throttle}
            failedMotorIndex={failedMotorIndex}
            crashed={stateRef.current.crashed}
          />
        )}
      </group>

      {trail.length >= 2 && (
        <Line points={trail} color="#2563eb" lineWidth={2} transparent opacity={0.65} />
      )}

      {cameraMode === "orbit" && <OrbitControls makeDefault target={[0, 1, 0]} />}
    </>
  );
}

export const ManualFlightViewport = forwardRef<ManualFlightHandle, ManualFlightViewportProps>(
  function ManualFlightViewport(props, ref) {
    const [resetSeq, setResetSeq] = useState(0);

    useImperativeHandle(
      ref,
      () => ({
        resetDrone: () => setResetSeq((n) => n + 1),
      }),
      []
    );

    return (
      <div className="h-full w-full bg-sky-50">
        <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 1.8, 3.6], fov: 55, far: 400 }}>
          <FlightScene {...props} resetSeq={resetSeq} />
        </Canvas>
      </div>
    );
  }
);
