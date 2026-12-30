from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image as RLImage,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import settings
from app.models import DroneConfiguration, Project, SimulationRun
from app.services.recommendation_service import generate_recommendations_for_run


def _render_matplotlib_chart(
    title: str,
    x_vals: list,
    y_series: list[tuple[str, list, str]],
    x_label: str,
    y_label: str,
) -> BytesIO | None:
    if not x_vals or not any(vals for _, vals, _ in y_series):
        return None
    fig, ax = plt.subplots(figsize=(6.4, 2.5), dpi=150)
    fig.patch.set_facecolor("#ffffff")
    ax.set_facecolor("#f8fafc")
    for label, vals, color in y_series:
        if vals and len(vals) == len(x_vals):
            ax.plot(x_vals, vals, label=label, color=color, linewidth=1.6)
    ax.set_title(title, fontsize=9, fontweight="bold", color="#0f172a")
    ax.set_xlabel(x_label, fontsize=8, color="#334155")
    ax.set_ylabel(y_label, fontsize=8, color="#334155")
    ax.grid(True, linestyle="--", alpha=0.4, color="#cbd5e1")
    ax.tick_params(labelsize=7, colors="#334155")
    if len(y_series) > 1:
        ax.legend(fontsize=7, loc="best")
    fig.tight_layout()
    buf = BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    buf.seek(0)
    return buf


def _styled_table(data: list[list], col_widths: list | None = None) -> Table:
    tbl = Table(data, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return tbl


def build_engineering_pdf_report(
    project: Project,
    config: DroneConfiguration | None,
    sim_run: SimulationRun | None,
) -> bytes:
    """
    Generate a 15-section academic & engineering PDF report containing project details,
    3D model metadata, physical parameters, test results, Matplotlib solver charts,
    captured 3D screenshots, recommendations, assumptions, and limitations.
    """
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"AeroSim Engineering Report - {project.name}",
    )

    styles = getSampleStyleSheet()
    h1 = ParagraphStyle(
        "AeroH1",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=6,
    )
    h2 = ParagraphStyle(
        "AeroH2",
        parent=styles["Heading2"],
        fontSize=11,
        textColor=colors.HexColor("#1d4ed8"),
        spaceBefore=10,
        spaceAfter=4,
    )
    body = ParagraphStyle(
        "AeroBody",
        parent=styles["Normal"],
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#1e293b"),
    )
    warn_box = ParagraphStyle(
        "AeroWarn",
        parent=body,
        backColor=colors.HexColor("#fef3c7"),
        borderPadding=6,
        textColor=colors.HexColor("#78350f"),
    )

    story: list = []

    # Header
    story.append(Paragraph("AEROSIM — UAV ENGINEERING VERIFICATION & FAILURE ANALYSIS REPORT", h1))
    story.append(
        Paragraph(
            f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
            f"Project ID: {project.id}",
            body,
        )
    )
    story.append(Spacer(1, 4 * mm))
    story.append(
        Paragraph(
            "<b>PRE-SCREENING DISCLAIMER:</b> AeroSim executes deterministic mathematical and simplified physical models. "
            "Simulated PASS results do NOT certify a real-world unmanned aerial vehicle as airworthy or safe for flight.",
            warn_box,
        )
    )

    # 1. Project Details
    story.append(Paragraph("1. Project Details", h2))
    story.append(
        _styled_table(
            [
                ["Field", "Value"],
                ["Project Name", project.name],
                ["Drone Type", project.drone_type],
                ["Current Project Status", project.status],
                ["Description", project.description or "None provided"],
                ["Last Updated", project.updated_at.strftime("%Y-%m-%d %H:%M UTC")],
            ],
            col_widths=[48 * mm, 128 * mm],
        )
    )

    # 2. Uploaded Drone Model Details
    story.append(Paragraph("2. Uploaded 3D Drone Model Details", h2))
    dm = project.drone_model
    if dm:
        dims = (dm.bounding_box or {}).get("dimensions", [])
        scaled_dims = [round(float(d) * dm.scale_factor, 4) for d in dims] if dims else []
        comp_summary = ", ".join(
            f"{c.mesh_name} ({c.semantic_label})" for c in (dm.components or [])[:8]
        )
        if len(dm.components or []) > 8:
            comp_summary += f" (+{len(dm.components) - 8} more)"
        story.append(
            _styled_table(
                [
                    ["Geometry Attribute", "Measured Value"],
                    ["File Name & Format", f"{dm.file_name} ({dm.file_format.upper()})"],
                    ["Vertices / Faces / Sub-Meshes", f"{dm.vertex_count:,} / {dm.face_count:,} / {dm.mesh_count}"],
                    ["Scale Factor", f"{dm.scale_factor}x"],
                    ["Scaled Bounding Box (m)", f"{scaled_dims[0]} × {scaled_dims[1]} × {scaled_dims[2]} m" if len(scaled_dims) == 3 else "N/A"],
                    ["Watertight / Est. Volume", f"{'Yes' if dm.is_watertight else 'No'} / {dm.estimated_volume_m3 if dm.estimated_volume_m3 is not None else 'N/A'}"],
                    ["Components", comp_summary or "Unassigned"],
                ],
                col_widths=[55 * mm, 121 * mm],
            )
        )
    else:
        story.append(Paragraph("No 3D CAD/mesh model was uploaded for this project.", body))

    # Snap config from simulation run if available, else active config
    snap = (sim_run.config_snapshot if sim_run and sim_run.config_snapshot else None) or (
        {
            "name": config.name,
            "general_params": config.general_params,
            "structural_params": config.structural_params,
            "motor_params": config.motor_params,
            "propeller_params": config.propeller_params,
            "battery_params": config.battery_params,
            "flight_params": config.flight_params,
        }
        if config
        else {}
    )
    gen = snap.get("general_params") or {}
    struc = snap.get("structural_params") or {}
    motors = snap.get("motor_params") or []
    prop = snap.get("propeller_params") or {}
    bat = snap.get("battery_params") or {}
    flt = snap.get("flight_params") or {}

    # 3. Physical Parameters
    story.append(Paragraph("3. Physical & Flight Parameters (SI Units)", h2))
    story.append(
        _styled_table(
            [
                ["Parameter", "Value", "Parameter", "Value"],
                ["Total Takeoff Mass", f"{gen.get('total_mass_kg', 'N/A')} kg", "Number of Motors", str(gen.get("number_of_motors", "N/A"))],
                ["Intended Payload", f"{gen.get('intended_payload_kg', 'N/A')} kg", "Max Operating Payload", f"{flt.get('max_operating_payload_kg', 'N/A')} kg"],
                ["Arm Length", f"{gen.get('arm_length_m', 'N/A')} m", "Target Flight Duration", f"{flt.get('target_flight_duration_min', 'N/A')} min"],
                ["Max Desired Velocity", f"{flt.get('max_desired_velocity_m_s', 'N/A')} m/s", "Wind Operating Limit", f"{flt.get('wind_operating_limit_m_s', 'N/A')} m/s"],
            ],
            col_widths=[44 * mm, 44 * mm, 44 * mm, 44 * mm],
        )
    )

    # 4. Material Properties
    story.append(Paragraph("4. Structural Material Properties", h2))
    story.append(
        _styled_table(
            [
                ["Property", "Value"],
                ["Frame Material", str(struc.get("frame_material", "Not configured"))],
                ["Anisotropic Flag", "Yes (simplified isotropic equivalent)" if struc.get("is_anisotropic") else "No (isotropic)"],
                ["Density", f"{struc.get('density_kg_m3', 'N/A')} kg/m³"],
                ["Young's Modulus / Poisson's Ratio", f"{float(struc['youngs_modulus_pa'])/1e9:.2f} GPa / {struc.get('poissons_ratio', 'N/A')}" if struc.get("youngs_modulus_pa") else "N/A"],
                ["Yield / Ultimate Tensile Strength", f"{float(struc['yield_strength_pa'])/1e6:.1f} MPa / {float(struc.get('ultimate_tensile_strength_pa') or 0)/1e6:.1f} MPa" if struc.get("yield_strength_pa") else "N/A"],
                ["Required Safety Factor / Allowable Deflection", f"{struc.get('safety_factor_requirement', 'N/A')} / {float(struc.get('allowable_deformation_m') or 0)*1000:.2f} mm"],
            ],
            col_widths=[64 * mm, 112 * mm],
        )
    )

    # 5. Motor, Propeller & Battery Specifications
    story.append(Paragraph("5. Propulsion & Battery Specifications", h2))
    m0 = motors[0] if motors else {}
    story.append(
        _styled_table(
            [
                ["Subsystem", "Specification"],
                ["Motors", f"{len(motors)} × {m0.get('model_name') or 'Motor'} | Max Thrust: {m0.get('max_thrust_n', 'N/A')} N | Power: {m0.get('power_rating_w', 'N/A')} W"],
                ["Propellers", f"Dia: {prop.get('diameter_m', 'N/A')} m | Pitch: {prop.get('pitch_m', 'N/A')} m | Blades: {prop.get('number_of_blades', 'N/A')}"],
                ["Battery", f"{bat.get('chemistry', 'N/A')} {bat.get('cell_count', '')}S | {bat.get('nominal_voltage_v', 'N/A')} V nom | {bat.get('capacity_mah', 'N/A')} mAh | {bat.get('max_continuous_discharge_c', 'N/A')}C"],
            ],
            col_widths=[36 * mm, 140 * mm],
        )
    )

    # 6 & 7. Test Cases Executed & PASS/FAIL/WARNING Summary
    story.append(Paragraph("6. Test Cases Executed", h2))
    if not sim_run:
        story.append(Paragraph("No simulation runs have been executed for this project yet.", body))
    else:
        executed_list = ", ".join(f"{t.test_code} ({t.test_name})" for t in sim_run.test_results if t.status != "NOT_RUN")
        story.append(Paragraph(f"Executed at {sim_run.created_at.strftime('%Y-%m-%d %H:%M UTC')} in {sim_run.execution_time_ms:.1f} ms: {executed_list}", body))

        story.append(Paragraph("7. PASS / FAIL / WARNING Summary", h2))
        story.append(
            _styled_table(
                [
                    ["Overall Status", "Total Executed", "Passed", "Failed", "Warnings"],
                    [
                        sim_run.overall_status,
                        str(sim_run.total_tests),
                        str(sim_run.passed_tests),
                        str(sim_run.failed_tests),
                        str(sim_run.warning_tests),
                    ],
                ],
                col_widths=[36 * mm, 35 * mm, 35 * mm, 35 * mm, 35 * mm],
            )
        )

        # 8. Numerical Analysis
        story.append(Paragraph("8. Numerical Analysis", h2))
        num_rows = [["Test", "Status", "Severity", "Key Numerical Results"]]
        for tr in sim_run.test_results:
            nr = tr.numerical_results or {}
            compact_kv = "; ".join(
                f"{k}={v}" for k, v in list(nr.items())[:5] if k != "assumptions"
            )
            num_rows.append(
                [
                    Paragraph(f"<b>{tr.test_code}</b><br/>{tr.test_name}", body),
                    tr.status,
                    tr.severity,
                    Paragraph(compact_kv or "—", body),
                ]
            )
        story.append(_styled_table(num_rows, col_widths=[36 * mm, 20 * mm, 22 * mm, 98 * mm]))

        # 9. Engineering Graphs
        story.append(PageBreak())
        story.append(Paragraph("9. Engineering Graphs (Computed Solver Output)", h2))
        by_code = {t.test_code: t for t in sim_run.test_results}

        chart_specs = []
        if by_code.get("TEST_01") and by_code["TEST_01"].timeseries_data:
            ts1 = by_code["TEST_01"].timeseries_data
            chart_specs.append(("Structural Load-Ramp Stress vs Time", ts1.get("time_s", []), [("Stress (MPa)", ts1.get("stress_mpa", []), "#dc2626")], "Time (s)", "MPa"))
        if by_code.get("TEST_03") and by_code["TEST_03"].timeseries_data:
            ts3 = by_code["TEST_03"].timeseries_data
            chart_specs.append(("Battery Terminal Voltage vs Time", ts3.get("time_min", []), [("Voltage (V)", ts3.get("voltage_v", []), "#2563eb")], "Time (min)", "Volts"))
        if by_code.get("TEST_05") and by_code["TEST_05"].timeseries_data:
            ts5 = by_code["TEST_05"].timeseries_data
            chart_specs.append(("6-DOF Altitude Tracking vs Time", ts5.get("time_s", []), [("Altitude (m)", ts5.get("z_m", []), "#2563eb"), ("Target (m)", ts5.get("target_altitude_m", []), "#64748b")], "Time (s)", "m"))
            chart_specs.append(("6-DOF Attitude (Roll, Pitch, Yaw) vs Time", ts5.get("time_s", []), [("Roll", ts5.get("roll_deg", []), "#dc2626"), ("Pitch", ts5.get("pitch_deg", []), "#16a34a"), ("Yaw", ts5.get("yaw_deg", []), "#2563eb")], "Time (s)", "deg"))
        if by_code.get("TEST_04") and by_code["TEST_04"].timeseries_data:
            ts4 = by_code["TEST_04"].timeseries_data
            chart_specs.append(("Wind Speed vs Max Position Deviation", ts4.get("sweep_wind_speed_m_s", []), [("Deviation (m)", ts4.get("sweep_position_deviation_m", []), "#d97706")], "Wind (m/s)", "m"))

        charts_added = 0
        for title, x_v, ys, xl, yl in chart_specs:
            img_buf = _render_matplotlib_chart(title, x_v, ys, xl, yl)
            if img_buf:
                story.append(RLImage(img_buf, width=165 * mm, height=64 * mm))
                story.append(Spacer(1, 2 * mm))
                charts_added += 1
        if charts_added == 0:
            story.append(Paragraph("No time-series charts available for the executed tests.", body))

    # 10. 3D Simulation Screenshots
    story.append(Paragraph("10. 3D Model & Simulation Screenshots", h2))
    proj_dir = settings.models_dir / project.id
    img_paths: list[tuple[str, Path]] = []
    thumb_path = proj_dir / "thumbnail.png"
    if thumb_path.exists():
        img_paths.append(("3D Model Preview Thumbnail", thumb_path))
    shot_dir = proj_dir / "screenshots"
    if shot_dir.exists():
        for sp in sorted(shot_dir.glob("*.png")):
            img_paths.append((f"3D Failure Replay: {sp.stem}", sp))

    if img_paths:
        for caption, path in img_paths:
            story.append(Paragraph(caption, body))
            story.append(RLImage(str(path), width=130 * mm, height=75 * mm))
            story.append(Spacer(1, 3 * mm))
    else:
        story.append(
            Paragraph(
                "No 3D viewport snapshots have been captured yet. Capture a snapshot in Model Workspace or Failure Analysis to embed 3D images here.",
                body,
            )
        )

    # 11. Failure Explanations
    story.append(Paragraph("11. Failure Explanations", h2))
    if sim_run:
        explained = [tr for tr in sim_run.test_results if tr.failure_explanation]
        if explained:
            for tr in explained:
                story.append(
                    Paragraph(f"<b>{tr.test_code} ({tr.status}):</b> {tr.failure_explanation}", body)
                )
        else:
            story.append(Paragraph("No test failures or warnings were triggered in this run.", body))
    else:
        story.append(Paragraph("No simulation results available.", body))

    # 12. Recommendations
    story.append(Paragraph("12. Deterministic Engineering Recommendations", h2))
    if sim_run:
        recs = generate_recommendations_for_run(sim_run)
        rec_rows = [["Test / Severity", "Problem & Root Cause", "Suggested Modification & Effect"]]
        for r in recs:
            rec_rows.append(
                [
                    Paragraph(f"<b>{r['test_code']}</b><br/>{r['severity']}", body),
                    Paragraph(f"<b>{r['identified_problem']}</b><br/>{r['root_cause']}", body),
                    Paragraph(f"{r['suggested_modification']}<br/><i>Effect: {r['expected_effect']}</i>", body),
                ]
            )
        story.append(_styled_table(rec_rows, col_widths=[26 * mm, 75 * mm, 75 * mm]))
    else:
        story.append(Paragraph("Run the automated test suite to generate recommendations.", body))

    # 13. Simulation Assumptions
    story.append(Paragraph("13. Simulation Assumptions", h2))
    assumptions_collected: list[str] = []
    if sim_run:
        for tr in sim_run.test_results:
            for a in (tr.numerical_results or {}).get("assumptions", []):
                if a not in assumptions_collected:
                    assumptions_collected.append(f"[{tr.test_code}] {a}")
    if assumptions_collected:
        for a in assumptions_collected:
            story.append(Paragraph(f"• {a}", body))
    else:
        story.append(Paragraph("• SI units (m, kg, s, N, Pa, V, A) enforced throughout.", body))

    # 14. Model Limitations
    story.append(Paragraph("14. Model Limitations", h2))
    limitations = [
        "3D CAD/mesh uploads provide geometry only; inertia tensor and arm cross-section properties use simplified parametric engineering estimates.",
        "Structural analysis uses a 1D/3D Euler-Bernoulli beam FEM model; local 3D stress concentrations at bolted joints, cutouts, and composite delamination are not modeled unless exported to an external 3D FEA solver (CalculiX).",
        "Aerodynamic wind resistance uses a bluff-body drag approximation (Cd=1.10) rather than full CFD or wind-tunnel polar measurements.",
        "Battery endurance is a theoretical hover-power estimate excluding ambient temperature derating, ESC thermal throttling, and forward-flight aerodynamics.",
    ]
    for lim in limitations:
        story.append(Paragraph(f"• {lim}", body))

    # 15. Overall Assessment
    story.append(Paragraph("15. Overall Assessment", h2))
    if sim_run:
        story.append(
            Paragraph(
                f"Overall pre-screening result for <b>{project.name}</b>: <b>{sim_run.overall_status}</b> "
                f"({sim_run.passed_tests} passed, {sim_run.failed_tests} failed, {sim_run.warning_tests} warnings out of {sim_run.total_tests} executed tests). "
                "Address all FAIL items and review WARNING margins prior to prototype fabrication. "
                "This automated report does not constitute airworthiness certification.",
                body,
            )
        )
    else:
        story.append(
            Paragraph(
                "Simulation has not yet been executed; no engineering assessment can be issued.",
                body,
            )
        )

    doc.build(story)
    return buf.getvalue()
