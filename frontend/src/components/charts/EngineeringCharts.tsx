import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TestResult } from "../../types/simulation";

interface EngineeringChartsProps {
  testResults: TestResult[];
}

function zipSeries(
  xKey: string,
  xValues: unknown,
  seriesMap: Record<string, unknown>
): Array<Record<string, number>> {
  if (!Array.isArray(xValues)) return [];
  return xValues.map((x, idx) => {
    const row: Record<string, number> = { [xKey]: Number(x) };
    for (const [k, arr] of Object.entries(seriesMap)) {
      if (Array.isArray(arr) && arr[idx] !== undefined && arr[idx] !== null) {
        row[k] = Number(arr[idx]);
      }
    }
    return row;
  });
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="mb-2.5 flex items-baseline justify-between gap-2 border-b border-slate-100 pb-2">
        <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
        <span className="text-[11px] text-slate-400">{subtitle}</span>
      </div>
      <div className="h-56 w-full">{children}</div>
    </div>
  );
}

const TOOLTIP_STYLE = {
  backgroundColor: "#ffffff",
  borderColor: "#cbd5e1",
  borderRadius: "8px",
  fontSize: "11px",
  color: "#0f172a",
};

export function EngineeringCharts({ testResults }: EngineeringChartsProps) {
  const byCode = new Map(testResults.map((t) => [t.test_code, t]));
  const t1 = byCode.get("TEST_01");
  const t3 = byCode.get("TEST_03");
  const t4 = byCode.get("TEST_04");
  const t5 = byCode.get("TEST_05");
  const t6 = byCode.get("TEST_06");

  const stressData =
    t1?.status !== "NOT_RUN" && t1?.timeseries_data
      ? zipSeries("time_s", t1.timeseries_data.time_s, {
          stress_mpa: t1.timeseries_data.stress_mpa,
        })
      : [];

  const deformData =
    t1?.status !== "NOT_RUN" && t1?.timeseries_data
      ? zipSeries("time_s", t1.timeseries_data.time_s, {
          deformation_mm: t1.timeseries_data.deformation_mm,
        })
      : [];

  const voltageData =
    t3?.status !== "NOT_RUN" && t3?.timeseries_data
      ? zipSeries("time_min", t3.timeseries_data.time_min, {
          voltage_v: t3.timeseries_data.voltage_v,
        })
      : [];

  const batteryUsageData =
    t3?.status !== "NOT_RUN" && t3?.timeseries_data
      ? zipSeries("time_min", t3.timeseries_data.time_min, {
          soc_pct: t3.timeseries_data.soc_pct,
          energy_wh: t3.timeseries_data.energy_consumed_wh,
        })
      : [];

  const motorThrustSeriesMap: Record<string, unknown> = {};
  if (t5?.status !== "NOT_RUN" && t5?.timeseries_data) {
    motorThrustSeriesMap.total_thrust_n = t5.timeseries_data.total_thrust_n;
    const perMotor = t5.timeseries_data.motor_thrusts_n;
    if (Array.isArray(perMotor)) {
      perMotor.forEach((arr, idx) => {
        motorThrustSeriesMap[`M${idx + 1}`] = arr;
      });
    }
  }
  const motorThrustData =
    t5?.status !== "NOT_RUN" && t5?.timeseries_data
      ? zipSeries("time_s", t5.timeseries_data.time_s, motorThrustSeriesMap)
      : [];

  const altitudeData =
    t5?.status !== "NOT_RUN" && t5?.timeseries_data
      ? zipSeries("time_s", t5.timeseries_data.time_s, {
          altitude_m: t5.timeseries_data.z_m,
          target_m: t5.timeseries_data.target_altitude_m,
        })
      : [];

  const positionData =
    t5?.status !== "NOT_RUN" && t5?.timeseries_data
      ? zipSeries("time_s", t5.timeseries_data.time_s, {
          x_m: t5.timeseries_data.x_m,
          y_m: t5.timeseries_data.y_m,
        })
      : [];

  const attitudeData =
    t5?.status !== "NOT_RUN" && t5?.timeseries_data
      ? zipSeries("time_s", t5.timeseries_data.time_s, {
          roll_deg: t5.timeseries_data.roll_deg,
          pitch_deg: t5.timeseries_data.pitch_deg,
          yaw_deg: t5.timeseries_data.yaw_deg,
        })
      : [];

  const windSweepData =
    t4?.status !== "NOT_RUN" && t4?.timeseries_data
      ? zipSeries("wind_m_s", t4.timeseries_data.sweep_wind_speed_m_s, {
          deviation_m: t4.timeseries_data.sweep_position_deviation_m,
          tilt_deg: t4.timeseries_data.sweep_tilt_deg,
        })
      : [];

  const payloadSweepData =
    t6?.status !== "NOT_RUN" && t6?.timeseries_data
      ? zipSeries("payload_kg", t6.timeseries_data.payload_kg, {
          margin_n: t6.timeseries_data.continuous_thrust_margin_n,
          twr: t6.timeseries_data.peak_twr,
        })
      : [];

  const motorKeys = Object.keys(motorThrustSeriesMap).filter((k) => k.startsWith("M"));
  const motorColors = ["#2563eb", "#16a34a", "#d97706", "#db2777", "#7c3aed", "#dc2626"];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {stressData.length > 0 && (
        <ChartCard title="Arm Stress Over Time" subtitle="MPa vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={stressData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit=" MPa" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="stress_mpa" name="Max Stress (MPa)" stroke="#dc2626" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {deformData.length > 0 && (
        <ChartCard title="Arm Bending Over Time" subtitle="mm vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={deformData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit=" mm" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="deformation_mm" name="Tip Bend (mm)" stroke="#d97706" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {voltageData.length > 0 && (
        <ChartCard title="Battery Voltage Over Flight" subtitle="Volts vs minutes">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={voltageData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_min" stroke="#64748b" fontSize={10} unit="m" />
              <YAxis stroke="#64748b" fontSize={10} unit="V" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="voltage_v" name="Voltage (V)" stroke="#2563eb" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {batteryUsageData.length > 0 && (
        <ChartCard title="Battery Charge & Energy Used" subtitle="% & Wh vs minutes">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={batteryUsageData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_min" stroke="#64748b" fontSize={10} unit="m" />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="soc_pct" name="Battery Left (%)" stroke="#16a34a" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="energy_wh" name="Energy Used (Wh)" stroke="#d97706" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {motorThrustData.length > 0 && (
        <ChartCard title="Motor Thrust During Flight" subtitle="Newtons vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={motorThrustData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit=" N" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="total_thrust_n" name="Total Thrust (N)" stroke="#0284c7" dot={false} strokeWidth={2} />
              {motorKeys.slice(0, 4).map((mk, idx) => (
                <Line
                  key={mk}
                  type="monotone"
                  dataKey={mk}
                  name={`${mk} (N)`}
                  stroke={motorColors[idx % motorColors.length]}
                  dot={false}
                  strokeWidth={1.3}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {altitudeData.length > 0 && (
        <ChartCard title="Flight Height (Altitude)" subtitle="meters vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={altitudeData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit=" m" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="altitude_m" name="Actual Height (m)" stroke="#2563eb" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="target_m" name="Target Height (m)" stroke="#94a3b8" strokeDasharray="4 4" dot={false} strokeWidth={1.5} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {positionData.length > 0 && (
        <ChartCard title="Side-to-Side Movement (X, Y)" subtitle="meters vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={positionData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit=" m" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="x_m" name="Forward/Back (m)" stroke="#16a34a" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="y_m" name="Left/Right (m)" stroke="#db2777" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {attitudeData.length > 0 && (
        <ChartCard title="Tilt Angles (Roll, Pitch, Yaw)" subtitle="degrees vs seconds">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={attitudeData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="time_s" stroke="#64748b" fontSize={10} unit="s" />
              <YAxis stroke="#64748b" fontSize={10} unit="°" />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="roll_deg" name="Roll (°)" stroke="#dc2626" dot={false} strokeWidth={1.8} />
              <Line type="monotone" dataKey="pitch_deg" name="Pitch (°)" stroke="#16a34a" dot={false} strokeWidth={1.8} />
              <Line type="monotone" dataKey="yaw_deg" name="Yaw (°)" stroke="#2563eb" dot={false} strokeWidth={1.8} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {windSweepData.length > 0 && (
        <ChartCard title="Drift in Stronger Wind" subtitle="meters vs wind m/s">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={windSweepData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="wind_m_s" stroke="#64748b" fontSize={10} unit=" m/s" />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="deviation_m" name="Max Drift (m)" stroke="#d97706" dot strokeWidth={2} />
              <Line type="monotone" dataKey="tilt_deg" name="Tilt (°)" stroke="#0284c7" dot strokeWidth={1.6} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      {payloadSweepData.length > 0 && (
        <ChartCard title="Extra Lift Left vs Payload Weight" subtitle="Newtons vs kg">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={payloadSweepData}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
              <XAxis dataKey="payload_kg" stroke="#64748b" fontSize={10} unit=" kg" />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line type="monotone" dataKey="margin_n" name="Extra Lift Left (N)" stroke="#16a34a" dot={false} strokeWidth={2} />
              <Line type="monotone" dataKey="twr" name="Thrust-to-Weight" stroke="#7c3aed" dot={false} strokeWidth={1.8} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}
    </div>
  );
}
