import { useEffect, useState, useCallback, useRef } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";
import { useVoiceContext } from "../context/VoiceActionContext.jsx";
import { listProduce, createProduce, deleteProduce, uploadCropVideo } from "../api/produce.js";
import { gradeQuality } from "../api/ai.js";
import FarmerProduceSlotsModal from "./FarmerProduceSlotsModal.jsx";

export function formatGradeDisplay(g) {
  if (!g) return "Grade B";
  const s = String(g).trim();
  if (s.toLowerCase() === "not inspected" || s.toLowerCase() === "not_inspected") return "Not Inspected";
  if (s.toLowerCase() === "rejected") return "REJECTED";
  if (s.toLowerCase().startsWith("grade ")) return s;
  if (s.toLowerCase() === "premium") return "Premium";
  return `Grade ${s.toUpperCase()}`;
}

const UNITS = ["kg", "quintal", "tonne", "dozen", "piece", "litre"];
const GRADES = ["A", "B", "C", "premium"];
const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato", 
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize", 
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];
const AVAILABILITY_OPTIONS = [
  { value: "Ready to Sell", labelKey: "fpmReadyToSell" },
  { value: "Coming Soon", labelKey: "fpmComingSoon" },
];

const EMPTY_FORM = {
  cropName: "",
  customCropName: "",
  variety: "",
  quantity: "",
  unit: "",
  expectedPrice: "",
  qualityGrade: "Grade A",
  farmerDeclaredGrade: "Grade A",
  aiQualityGrade: "Not Inspected",
  aiAssessment: null,
  harvestDate: "",
  availability: "Ready to Sell",
  location: "",
  latitude: null,
  longitude: null,
  locationAccuracy: null,
  locationSource: "manual",
  images: [],
  additionalNotes: "",
};

export default function FarmerProduceManager() {
  const { t } = useLanguage();
  const { registerSectionActions, unregisterSectionActions, setCurrentSelection } = useVoiceContext();

  const [produce, setProduce] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [success, setSuccess] = useState("");
  const [aiInspectionLoading, setAiInspectionLoading] = useState(false);
  const [aiInspectionError, setAiInspectionError] = useState("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [gpsSuccess, setGpsSuccess] = useState(false);

  // ── Crop Short Video (30s) state ─────────────────────────────────────────
  const [videoBlob, setVideoBlob] = useState(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoSourceType, setVideoSourceType] = useState(null); // 'record' | 'gallery'
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [videoError, setVideoError] = useState("");
  const [expandedVideoId, setExpandedVideoId] = useState(null);
  const [slotsModalProduceItem, setSlotsModalProduceItem] = useState(null);

  const cameraStreamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const videoRecordPreviewRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const galleryInputRef = useRef(null);

  const cleanupVideoState = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
  }, []);

  const removeVideo = useCallback(() => {
    cleanupVideoState();
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
    }
    setVideoBlob(null);
    setVideoPreviewUrl(null);
    setVideoDuration(0);
    setVideoSourceType(null);
    setVideoError("");
    if (galleryInputRef.current) {
      galleryInputRef.current.value = "";
    }
  }, [cleanupVideoState, videoPreviewUrl]);

  useEffect(() => {
    return () => {
      cleanupVideoState();
    };
  }, [cleanupVideoState]);

  useEffect(() => {
    if (isRecording && videoRecordPreviewRef.current && cameraStreamRef.current) {
      videoRecordPreviewRef.current.srcObject = cameraStreamRef.current;
      videoRecordPreviewRef.current.play().catch(() => {});
    }
  }, [isRecording]);

  async function startCameraRecording() {
    setVideoError("");
    cleanupVideoState();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVideoError(
        t("fpmCameraNotSupported") || "Camera access is not supported by your browser. Please choose a video from your gallery."
      );
      return;
    }

    try {
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
      } catch (e1) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch (e2) {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }

      cameraStreamRef.current = stream;
      if (videoRecordPreviewRef.current) {
        videoRecordPreviewRef.current.srcObject = stream;
        videoRecordPreviewRef.current.play().catch(() => {});
      }

      const mimeTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/mp4",
      ];
      const selectedMime = mimeTypes.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";

      const options = selectedMime ? { mimeType: selectedMime } : {};
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || "video/webm";
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
          setVideoBlob(blob);
          setVideoPreviewUrl(url);
          setVideoSourceType("record");
        }
      };

      recorder.start(500);
      setIsRecording(true);
      setRecordingSeconds(0);

      let elapsed = 0;
      recordingTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSeconds(elapsed);
        setVideoDuration(elapsed);

        if (elapsed >= 30) {
          stopCameraRecording();
        }
      }, 1000);
    } catch (err) {
      cleanupVideoState();
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setVideoError(
          t("fpmCameraPermDenied") || "Camera permission denied. Please allow camera access in your browser settings or choose a video from your gallery."
        );
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setVideoError(
          t("fpmCameraNotFound") || "No camera device found. Please choose a video from your gallery."
        );
      } else {
        setVideoError(err.message || "Could not open camera for recording.");
      }
    }
  }

  function stopCameraRecording() {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      try {
        mediaRecorderRef.current.stop();
      } catch (_) {}
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    setIsRecording(false);
  }

  function cancelCameraRecording() {
    cleanupVideoState();
    setVideoError("");
  }

  function handleGalleryVideo(e) {
    setVideoError("");
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const allowedTypes = [
      "video/mp4",
      "video/webm",
      "video/ogg",
      "video/quicktime",
      "video/x-m4v",
    ];
    if (file.type && !file.type.startsWith("video/") && !allowedTypes.includes(file.type.toLowerCase())) {
      setVideoError(
        t("fpmVideoUnsupported") || "Unsupported video format. Please select an MP4, WebM, or MOV video file."
      );
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const tempVideo = document.createElement("video");
    tempVideo.preload = "metadata";
    tempVideo.src = objectUrl;

    tempVideo.onloadedmetadata = () => {
      const duration = tempVideo.duration;
      if (!Number.isFinite(duration) || isNaN(duration) || duration <= 0) {
        setVideoError(
          t("fpmVideoCorrupt") || "Could not read video metadata. The video file may be corrupt or unsupported."
        );
        URL.revokeObjectURL(objectUrl);
        if (galleryInputRef.current) galleryInputRef.current.value = "";
        return;
      }

      if (duration > 30.5) {
        setVideoError(
          t("fpmVideoTooLong", { sec: Math.round(duration) }) ||
            `Video exceeds 30-second limit (duration: ${Math.round(duration)}s). Please select or record a video of 30 seconds or less.`
        );
        URL.revokeObjectURL(objectUrl);
        if (galleryInputRef.current) galleryInputRef.current.value = "";
        return;
      }

      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoBlob(file);
      setVideoPreviewUrl(objectUrl);
      setVideoDuration(Math.round(duration) || 1);
      setVideoSourceType("gallery");
      setVideoError("");
    };

    tempVideo.onerror = () => {
      setVideoError(
        t("fpmVideoCorrupt") || "Failed to load video. The file may be corrupt or in an unsupported format."
      );
      URL.revokeObjectURL(objectUrl);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
    };
  }

  const fetchProduce = useCallback(async () => {
    setLoadState("loading");
    const res = await listProduce();
    if (res.ok) {
      setProduce(Array.isArray(res.data.produce) ? res.data.produce : []);
      setLoadState("ready");
    } else {
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    fetchProduce();
    const handleProduceUpdate = () => {
      fetchProduce();
    };
    window.addEventListener("produceUpdated", handleProduceUpdate);
    return () => {
      window.removeEventListener("produceUpdated", handleProduceUpdate);
    };
  }, [fetchProduce]);

  function openForm() {
    setErrors({});
    setSubmitError("");
    setSuccess("");
    removeVideo();
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function closeForm() {
    if (submitting) return;
    cleanupVideoState();
    removeVideo();
    setShowForm(false);
    setErrors({});
    setSubmitError("");
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => {
      const updated = { ...prev, [name]: value };
      if (name === "qualityGrade") {
        updated.farmerDeclaredGrade = value;
        if (updated.aiAssessment && updated.aiQualityGrade && updated.aiQualityGrade !== "Not Inspected") {
          const cleanFarmer = String(value).replace(/^grade\s*/i, "").trim().toUpperCase();
          const cleanAi = String(updated.aiQualityGrade).replace(/^grade\s*/i, "").trim().toUpperCase();
          updated.aiAssessment = {
            ...updated.aiAssessment,
            status: cleanFarmer === cleanAi ? "Verified" : "Mismatch",
          };
        }
      }
      if (name === "location" && prev.locationSource === "gps") {
        updated.locationSource = "manual";
      }
      return updated;
    });
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
    if (success) setSuccess("");
    if (submitError) setSubmitError("");
    if (name === "location" && gpsSuccess) setGpsSuccess(false);
  }

  function handleUseCurrentLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError(t("gpsNotSupported") || "Geolocation is not supported by your browser or device.");
      return;
    }
    setGpsLoading(true);
    setGpsError("");
    setGpsSuccess(false);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        let locationLabel = form.location;
        try {
          const revRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=14&addressdetails=1`,
            { headers: { Accept: "application/json" } }
          );
          if (revRes.ok) {
            const revData = await revRes.json();
            const addr = revData.address || {};
            const readable = [
              addr.village || addr.town || addr.city || addr.suburb || addr.county,
              addr.state_district || addr.state,
            ].filter(Boolean).join(", ");
            if (readable) {
              locationLabel = readable;
            } else if (revData.display_name) {
              locationLabel = revData.display_name.split(",").slice(0, 3).join(", ");
            }
          }
        } catch (_) {}

        if (!locationLabel || !locationLabel.trim()) {
          locationLabel = `Farm (${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E)`;
        }

        setForm((prev) => ({
          ...prev,
          location: locationLabel,
          latitude: lat,
          longitude: lng,
          locationAccuracy: accuracy,
          locationSource: "gps",
        }));
        setGpsLoading(false);
        setGpsSuccess(true);
      },
      (err) => {
        setGpsLoading(false);
        let msg = "Could not retrieve GPS location.";
        if (err.code === 1) {
          msg = t("gpsPermissionDenied") || "Location access was denied. You can enter your location manually.";
        } else if (err.code === 2) {
          msg = t("gpsPositionUnavailable") || "GPS position unavailable. Please enter your location manually.";
        } else if (err.code === 3) {
          msg = t("gpsTimeout") || "Location request timed out. Please try again or enter location manually.";
        }
        setGpsError(msg);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  }

  function handleChangeLocation() {
    setForm((prev) => ({
      ...prev,
      latitude: null,
      longitude: null,
      locationAccuracy: null,
      locationSource: "manual",
    }));
    setGpsSuccess(false);
    setGpsError("");
  }

  async function handleRunAiQualityInspection(imageFileOrBlob, targetCropName) {
    if (!imageFileOrBlob) return;
    setAiInspectionLoading(true);
    setAiInspectionError("");
    try {
      const res = await gradeQuality(imageFileOrBlob, targetCropName || form.cropName || "Produce");
      if (res.ok && res.data?.qualityAssessment) {
        const rawAiGrade = res.data.qualityAssessment.grade;
        const assessedGrade = rawAiGrade === "REJECTED"
          ? "REJECTED"
          : rawAiGrade === "Premium"
          ? "Premium"
          : `Grade ${String(rawAiGrade).replace(/^grade\s*/i, "").toUpperCase()}`;

        const farmerDeclared = form.farmerDeclaredGrade || form.qualityGrade || "Grade A";
        const cleanFarmer = String(farmerDeclared).replace(/^grade\s*/i, "").trim().toUpperCase();
        const cleanAi = String(assessedGrade).replace(/^grade\s*/i, "").trim().toUpperCase();
        const status = (cleanFarmer === cleanAi) ? "Verified" : "Mismatch";

        const assessmentObj = {
          grade: assessedGrade,
          status,
          analysis: res.data.analysis || res.data.qualityAssessment.reasons || "",
          visibleDefects: res.data.qualityAssessment.visibleDefects || "None significant observed",
          freshnessAssessment: res.data.qualityAssessment.freshnessAssessment || "Standard",
          isProduce: res.data.isProduce ?? true,
          inspectedAt: new Date().toISOString(),
        };

        setForm((prev) => ({
          ...prev,
          aiQualityGrade: assessedGrade,
          aiAssessment: assessmentObj,
        }));
      } else {
        setAiInspectionError(res.data?.message || "Could not complete AI quality inspection. Please try again.");
      }
    } catch (err) {
      setAiInspectionError(err.message || "AI quality check error.");
    } finally {
      setAiInspectionLoading(false);
    }
  }

  function handleImageUpload(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target.result;
        setForm((prev) => ({
          ...prev,
          images: [...prev.images, dataUrl].slice(0, 4),
        }));
      };
      reader.readAsDataURL(file);
    });
  }

  function removeImage(idx) {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== idx),
    }));
  }

  function validate() {
    const next = {};
    const finalCropName = form.cropName === "Other" ? form.customCropName : form.cropName;
    if (!finalCropName || !String(finalCropName).trim()) {
      next.cropName = t("errorCropNameRequired");
    }
    if (form.quantity === "" || form.quantity === null) {
      next.quantity = t("errorQuantityRequired");
    } else {
      const qty = Number(form.quantity);
      if (!Number.isFinite(qty) || qty <= 0) next.quantity = t("errorQuantityPositive");
    }
    if (!form.unit) next.unit = t("errorUnitRequired");
    if (form.expectedPrice === "" || form.expectedPrice === null) {
      next.expectedPrice = t("errorPriceRequired");
    } else {
      const price = Number(form.expectedPrice);
      if (!Number.isFinite(price) || price < 0) next.expectedPrice = t("errorPriceNegative");
    }
    return next;
  }

  function fmtDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return isNaN(date.getTime())
      ? "—"
      : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function fmtPrice(value) {
    if (value === undefined || value === null || value === "") return "—";
    const num = Number(value);
    return !Number.isFinite(num) ? "—" : "₹" + num.toLocaleString("en-IN");
  }

  async function executeDelete(id, skipConfirm = false) {
    if (!skipConfirm && !window.confirm(t("fpmDeleteConfirm"))) return;
    const res = await deleteProduce(id);
    if (res.ok) {
      setSuccess(t("fpmDeleteSuccess"));
      await fetchProduce();
    } else {
      setSubmitError(res.data?.message || t("fpmDeleteError"));
    }
  }

  async function handleDelete(id) {
    return executeDelete(id, false);
  }

  useEffect(() => {
    registerSectionActions("crops", {
      onOpen: () => {
        openForm();
      },
      onCreate: (params) => {
        openForm();
        if (params && typeof params === "object") {
          setForm((prev) => ({
            ...prev,
            cropName: params.cropName || prev.cropName,
            quantity: params.quantity !== undefined ? String(params.quantity) : prev.quantity,
            unit: params.unit || prev.unit,
            expectedPrice: params.expectedPrice !== undefined ? String(params.expectedPrice) : prev.expectedPrice,
          }));
        }
      },
      onSelect: (itemOrCrop) => {
        const queryStr = String(itemOrCrop || "").toLowerCase();
        const found = produce.find(
          (p) => p.cropName?.toLowerCase().includes(queryStr) || p._id === itemOrCrop || p.id === itemOrCrop
        ) || produce[0];
        if (found) {
          setCurrentSelection({
            type: "crop",
            id: found._id || found.id,
            title: found.cropName,
            raw: found,
          });
        }
      },
      onDelete: async (cropNameOrId) => {
        const found = produce.find(
          (p) =>
            p.cropName?.toLowerCase() === String(cropNameOrId).toLowerCase() ||
            p._id === cropNameOrId ||
            p.id === cropNameOrId
        );
        if (found) {
          await executeDelete(found._id || found.id, true);
        }
      },
    });

    return () => {
      unregisterSectionActions("crops");
    };
  }, [registerSectionActions, unregisterSectionActions, produce, setCurrentSelection]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const next = validate();
    setErrors(next);
    setSubmitError("");
    setSuccess("");
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    const finalCropName = form.cropName === "Other" ? form.customCropName : form.cropName;
    const safeHarvestDate = form.harvestDate && !isNaN(new Date(form.harvestDate).getTime())
      ? new Date(form.harvestDate).toISOString()
      : undefined;

    let uploadedVideoUrl = "";
    if (videoBlob) {
      const uploadRes = await uploadCropVideo(videoBlob);
      if (!uploadRes.ok) {
        setSubmitting(false);
        setSubmitError(
          uploadRes.data?.message || t("fpmVideoUploadFailed") || "Failed to upload crop video. Please try again."
        );
        return;
      }
      uploadedVideoUrl = uploadRes.data?.videoUrl || uploadRes.data?.cropVideoUrl || "";
    }

    const farmerDeclared = form.farmerDeclaredGrade || form.qualityGrade || "Grade A";
    const payload = {
      cropName: String(finalCropName).trim(),
      variety: form.variety ? String(form.variety).trim() : "",
      quantity: Number(form.quantity),
      unit: form.unit,
      expectedPrice: Number(form.expectedPrice),
      qualityGrade: farmerDeclared,
      farmerDeclaredGrade: farmerDeclared,
      aiQualityGrade: form.aiQualityGrade || "Not Inspected",
      aiAssessment: form.aiAssessment || null,
      harvestDate: safeHarvestDate,
      availability: form.availability || "Ready to Sell",
      location: form.location ? String(form.location).trim() : "",
      latitude: form.latitude !== null && form.latitude !== undefined ? Number(form.latitude) : undefined,
      longitude: form.longitude !== null && form.longitude !== undefined ? Number(form.longitude) : undefined,
      locationAccuracy: form.locationAccuracy || undefined,
      locationSource: form.locationSource || "manual",
      coordinates: (form.latitude !== null && form.longitude !== null && form.latitude !== undefined && form.longitude !== undefined)
        ? [Number(form.longitude), Number(form.latitude)]
        : undefined,
      images: form.images,
      videoUrl: uploadedVideoUrl,
      cropVideoUrl: uploadedVideoUrl,
      additionalNotes: form.additionalNotes ? String(form.additionalNotes).trim() : "",
    };

    const res = await createProduce(payload);
    setSubmitting(false);

    if (res.ok) {
      removeVideo();
      setForm(EMPTY_FORM);
      setErrors({});
      setShowForm(false);
      setSuccess(t("produceSuccess") || "Produce listing published successfully!");
      await fetchProduce();
    } else {
      setSubmitError(
        res.status === 0
          ? (t("produceNetworkError") || "Network error. Please try again.")
          : res.data && res.data.message
          ? res.data.message
          : (t("produceSubmitError") || "Failed to publish produce listing.")
      );
    }
  }

  const fieldError = (name) =>
    errors[name] ? (
      <span className="produce-error-text" style={{ color: "#c62828", fontSize: "12px", display: "block", marginTop: "4px" }}>
        {errors[name]}
      </span>
    ) : null;

  return (
    <section className="dash-section" style={{ maxWidth: "880px", margin: "0 auto" }}>
      <div className="dash-section-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span className="dash-section-icon" aria-hidden="true" style={{ fontSize: "24px" }}>🌾</span>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.25rem", color: "#1b5e20" }}>{t("fpmCurrentCropsProduce")}</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.85rem", color: "#666" }}>
              {t("featFarmerProduceDesc") || "Manage your listed produce, track availability, and sell directly to buyers."}
            </p>
          </div>
        </div>
        {!showForm && loadState === "ready" && (
          <button type="button" className="btn btn-primary produce-add-btn" onClick={openForm} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span>➕</span> {t("addProduce")}
          </button>
        )}
      </div>

      {success && (
        <div className="produce-success" style={{ background: "#e8f5e9", color: "#2e7d32", padding: "12px 16px", borderRadius: "8px", marginBottom: "16px", border: "1px solid #c8e6c9", fontWeight: "600" }}>
          ✅ {success}
        </div>
      )}

      {showForm && (
        <form
          className="produce-form"
          onSubmit={handleSubmit}
          noValidate
          style={{
            background: "#ffffff",
            border: "1px solid #e0e6ed",
            borderRadius: "14px",
            padding: "24px",
            boxShadow: "0 4px 16px rgba(0, 0, 0, 0.05)",
            marginBottom: "24px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e8ede8", paddingBottom: "12px", marginBottom: "20px" }}>
            <div>
              <h3 className="produce-form-title" style={{ margin: 0, color: "#1b5e20", fontSize: "1.2rem", fontWeight: "700" }}>
                🌾 {t("addProduceTitle") || "Add New Produce Listing"}
              </h3>
              <p style={{ margin: "4px 0 0", color: "#666", fontSize: "13px" }}>
                Fill in the details below to list your crop for buyers across India.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={submitting}
              style={{ background: "none", border: "none", fontSize: "18px", color: "#888", cursor: "pointer" }}
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          {/* SECTION 1 — BASIC PRODUCE DETAILS */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <h4 style={{ margin: "0 0 14px 0", color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              🌿 {t("fpmSecBasicDetails") || "Section 1: Basic Produce Details"}
            </h4>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
              {/* Crop */}
              <div className="field">
                <label className="field-label" htmlFor="cropName" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("cropNameLabel")} *
                </label>
                <select
                  id="cropName"
                  name="cropName"
                  className="field-input"
                  value={form.cropName}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                >
                  <option value="">{t("fpmSelectCrop")}</option>
                  {CROPS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                  <option value="Other">{t("fpmOtherSpecify")}</option>
                </select>
                {fieldError("cropName")}
              </div>

              {/* Custom Crop Name if Other */}
              {form.cropName === "Other" && (
                <div className="field">
                  <label className="field-label" htmlFor="customCropName" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                    {t("fpmSpecifyCropName")} *
                  </label>
                  <input
                    id="customCropName"
                    name="customCropName"
                    className="field-input"
                    placeholder={t("cropNamePlaceholder")}
                    value={form.customCropName}
                    onChange={handleChange}
                    disabled={submitting}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                  />
                </div>
              )}

              {/* Variety */}
              <div className="field">
                <label className="field-label" htmlFor="variety" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("varietyLabel")}
                </label>
                <input
                  id="variety"
                  name="variety"
                  className="field-input"
                  placeholder={t("fpmVarietyPlaceholder")}
                  value={form.variety}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                />
                {fieldError("variety")}
              </div>

              {/* Quantity */}
              <div className="field">
                <label className="field-label" htmlFor="quantity" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("cropQtyLabel")} *
                </label>
                <input
                  id="quantity"
                  name="quantity"
                  type="number"
                  min="0"
                  step="any"
                  className="field-input"
                  placeholder={t("fpmQuantityPlaceholder")}
                  value={form.quantity}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                />
                {fieldError("quantity")}
              </div>

              {/* Unit */}
              <div className="field">
                <label className="field-label" htmlFor="unit" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("unitLabel")} *
                </label>
                <select
                  id="unit"
                  name="unit"
                  className="field-input"
                  value={form.unit}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                >
                  <option value="">{t("selectUnit")}</option>
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                {fieldError("unit")}
              </div>

              {/* Harvest Date */}
              <div className="field">
                <label className="field-label" htmlFor="harvestDate" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("harvestDateLabel")}
                </label>
                <input
                  id="harvestDate"
                  name="harvestDate"
                  type="date"
                  className="field-input"
                  value={form.harvestDate}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                />
              </div>

              {/* Availability */}
              <div className="field">
                <label className="field-label" htmlFor="availability" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("fpmAvailability") || "Availability"} *
                </label>
                <select
                  id="availability"
                  name="availability"
                  className="field-input"
                  value={form.availability}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
                >
                  {AVAILABILITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelKey) || opt.value}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 2 — PRICING */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <h4 style={{ margin: "0 0 14px 0", color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              💰 {t("fpmSecPricing") || "Section 2: Pricing"}
            </h4>
            <div style={{ maxWidth: "320px" }}>
              <div className="field">
                <label className="field-label" htmlFor="expectedPrice" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                  {t("expectedPriceLabel")} (₹) *
                </label>
                <div style={{ position: "relative" }}>
                  <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#666", fontWeight: "700" }}>₹</span>
                  <input
                    id="expectedPrice"
                    name="expectedPrice"
                    type="number"
                    min="0"
                    step="any"
                    className="field-input"
                    placeholder={t("fpmExpectedPricePlaceholder")}
                    value={form.expectedPrice}
                    onChange={handleChange}
                    disabled={submitting}
                    style={{ width: "100%", padding: "8px 12px 8px 28px", borderRadius: "6px", border: "1px solid #ccc" }}
                  />
                </div>
                {fieldError("expectedPrice")}
              </div>
            </div>
          </div>

          {/* SECTION 3 — QUALITY & TRANSPARENT AI ASSESSMENT */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "8px" }}>
              <h4 style={{ margin: 0, color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                🏅 {t("fpmSecQuality") || "Section 3: Quality & Grade Transparency"}
              </h4>
              {form.aiQualityGrade && form.aiQualityGrade !== "Not Inspected" && (
                <span
                  style={{
                    background: form.aiAssessment?.status === "Verified" ? "#dcfce7" : "#fef3c7",
                    color: form.aiAssessment?.status === "Verified" ? "#166534" : "#92400e",
                    border: `1px solid ${form.aiAssessment?.status === "Verified" ? "#86efac" : "#fcd34d"}`,
                    padding: "3px 10px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  {form.aiAssessment?.status === "Verified" ? "✅ AI Status: Verified" : "⚠️ AI Status: Mismatch"}
                </span>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px" }}>
              {/* 1. Farmer Declared Grade Dropdown (Kept and preserved) */}
              <div className="field" style={{ background: "#ffffff", padding: "12px", borderRadius: "8px", border: "1px solid #e5e7eb" }}>
                <label className="field-label" htmlFor="qualityGrade" style={{ fontWeight: "700", fontSize: "13px", color: "#1f2937", display: "flex", alignItems: "center", gap: "6px" }}>
                  👨‍🌾 {t("farmerDeclaredGradeLabel") || "Farmer Declared Grade"}
                </label>
                <span style={{ fontSize: "11px", color: "#6b7280", display: "block", marginBottom: "8px" }}>
                  Select your crop grade according to your harvest quality:
                </span>
                <select
                  id="qualityGrade"
                  name="qualityGrade"
                  className="field-input"
                  value={form.qualityGrade}
                  onChange={handleChange}
                  disabled={submitting}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1.5px solid #10b981", fontWeight: "600", fontSize: "14px" }}
                >
                  <option value="Grade A">Grade A</option>
                  <option value="Grade B">Grade B</option>
                  <option value="Grade C">Grade C</option>
                  <option value="Premium">Premium</option>
                </select>
                <div style={{ marginTop: "6px", fontSize: "12px", color: "#4b5563" }}>
                  Current: <strong>{formatGradeDisplay(form.farmerDeclaredGrade || form.qualityGrade)}</strong>
                </div>
              </div>

              {/* 2. Separate AI Quality Assessment Box */}
              <div style={{ background: "#ffffff", padding: "12px", borderRadius: "8px", border: "1px solid #e5e7eb", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <label style={{ fontWeight: "700", fontSize: "13px", color: "#1f2937", display: "flex", alignItems: "center", gap: "6px" }}>
                      🤖 {t("aiQualityGradeLabel") || "AI Quality Assessment"}
                    </label>
                    <span
                      style={{
                        fontSize: "11px",
                        padding: "2px 8px",
                        borderRadius: "4px",
                        fontWeight: 600,
                        background: (!form.aiQualityGrade || form.aiQualityGrade === "Not Inspected") ? "#f3f4f6" : form.aiAssessment?.status === "Verified" ? "#f0fdf4" : "#fffbeb",
                        color: (!form.aiQualityGrade || form.aiQualityGrade === "Not Inspected") ? "#6b7280" : form.aiAssessment?.status === "Verified" ? "#166534" : "#b45309",
                        border: `1px solid ${(!form.aiQualityGrade || form.aiQualityGrade === "Not Inspected") ? "#d1d5db" : form.aiAssessment?.status === "Verified" ? "#86efac" : "#fde68a"}`,
                      }}
                    >
                      {form.aiQualityGrade && form.aiQualityGrade !== "Not Inspected" ? (form.aiAssessment?.status === "Verified" ? "Verified" : "Mismatch") : "Not Inspected"}
                    </span>
                  </div>

                  <div style={{ fontSize: "14px", fontWeight: "700", color: form.aiQualityGrade && form.aiQualityGrade !== "Not Inspected" ? "#166534" : "#6b7280", margin: "6px 0" }}>
                    {formatGradeDisplay(form.aiQualityGrade || "Not Inspected")}
                  </div>

                  {form.aiAssessment?.analysis && (
                    <div style={{ fontSize: "12px", color: "#4b5563", background: "#f9fafb", padding: "6px 8px", borderRadius: "6px", borderLeft: "3px solid #3b82f6", marginTop: "4px" }}>
                      🔍 <em>{form.aiAssessment.analysis}</em>
                    </div>
                  )}
                </div>

                {/* AI Inspection Trigger */}
                <div style={{ marginTop: "10px" }}>
                  {form.images && form.images.length > 0 ? (
                    <button
                      type="button"
                      disabled={aiInspectionLoading}
                      onClick={async () => {
                        try {
                          const res = await fetch(form.images[0]);
                          const blob = await res.blob();
                          const file = new File([blob], "produce-photo.jpg", { type: blob.type || "image/jpeg" });
                          await handleRunAiQualityInspection(file, form.cropName === "Other" ? form.customCropName : form.cropName);
                        } catch (e) {
                          setAiInspectionError("Failed to process image for AI inspection: " + e.message);
                        }
                      }}
                      style={{
                        width: "100%",
                        background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        padding: "7px 12px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: aiInspectionLoading ? "not-allowed" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                      }}
                    >
                      {aiInspectionLoading ? "⏳ Inspecting with Gemini AI..." : "✨ Run AI Quality Inspection on Photo"}
                    </button>
                  ) : (
                    <span style={{ fontSize: "11px", color: "#9ca3af", fontStyle: "italic", display: "block" }}>
                      💡 Upload a crop photo in Section 5 to run Gemini AI Quality Inspection.
                    </span>
                  )}

                  {aiInspectionError && (
                    <div style={{ color: "#dc2626", fontSize: "11px", marginTop: "4px" }}>
                      {aiInspectionError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 4 — LOCATION */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", flexWrap: "wrap", gap: "8px" }}>
              <h4 style={{ margin: 0, color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                📍 {t("fpmSecLocation") || "Section 4: Location"}
              </h4>
              {form.latitude !== null && form.longitude !== null && (
                <span
                  style={{
                    background: "#dcfce7",
                    color: "#166534",
                    border: "1px solid #86efac",
                    padding: "2px 8px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  🛰️ GPS: {Number(form.latitude).toFixed(4)}°N, {Number(form.longitude).toFixed(4)}°E
                </span>
              )}
            </div>

            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", flexWrap: "wrap", gap: "8px" }}>
                <label className="field-label" htmlFor="location" style={{ fontWeight: "600", fontSize: "13px", color: "#333", margin: 0 }}>
                  {t("locationLabel") || "Location / Village"}
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    disabled={gpsLoading || submitting}
                    onClick={handleUseCurrentLocation}
                    style={{
                      background: "#166534",
                      color: "#fff",
                      border: "none",
                      borderRadius: "6px",
                      padding: "5px 10px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: gpsLoading ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    {gpsLoading ? (t("gpsDetecting") || "⏳ Detecting GPS...") : `📍 ${t("useCurrentLocation") || "Use My Current Location"}`}
                  </button>
                  {form.locationSource === "gps" && (
                    <button
                      type="button"
                      onClick={handleChangeLocation}
                      style={{
                        background: "#f3f4f6",
                        color: "#374151",
                        border: "1px solid #d1d5db",
                        borderRadius: "6px",
                        padding: "5px 10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      ✏️ {t("changeLocation") || "Change Location"}
                    </button>
                  )}
                </div>
              </div>

              <input
                id="location"
                name="location"
                className="field-input"
                placeholder={t("fpmLocationPlaceholder") || "Enter farm location or village name"}
                value={form.location}
                onChange={handleChange}
                disabled={submitting}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #ccc" }}
              />
              {gpsSuccess && (
                <div style={{ color: "#166534", fontSize: "12px", marginTop: "4px", fontWeight: 600 }}>
                  ✅ {t("gpsCaptured") || "Device GPS coordinates captured"} ({Number(form.latitude).toFixed(4)}°, {Number(form.longitude).toFixed(4)}°).
                </div>
              )}
              {gpsError && (
                <div style={{ color: "#b45309", fontSize: "12px", marginTop: "4px", background: "#fffbeb", padding: "4px 8px", borderRadius: "4px", border: "1px solid #fde68a" }}>
                  ⚠️ {gpsError}
                </div>
              )}
            </div>
          </div>

          {/* SECTION 5 — CROP PHOTOS */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <h4 style={{ margin: "0 0 14px 0", color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              📸 {t("fpmSecPhotos") || "Section 5: Crop Photos"}
            </h4>
            <div style={{ background: "#f0fdf4", border: "2px dashed #86efac", borderRadius: "10px", padding: "16px", textAlign: "center" }}>
              <label htmlFor="crop-photos-upload" style={{ cursor: "pointer", display: "inline-block" }}>
                <span style={{ fontSize: "28px", display: "block", marginBottom: "4px" }}>📷</span>
                <span style={{ fontWeight: "700", color: "#166534", fontSize: "14px" }}>
                  {t("fpmUploadCropPhotos") || "Upload Crop Photos"}
                </span>
                <span style={{ display: "block", color: "#666", fontSize: "12px", marginTop: "2px" }}>
                  PNG, JPG or WEBP (Max 4 photos)
                </span>
                <input
                  id="crop-photos-upload"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageUpload}
                  disabled={submitting}
                  style={{ display: "none" }}
                />
              </label>

              {form.images.length > 0 && (
                <div style={{ display: "flex", gap: "12px", marginTop: "16px", flexWrap: "wrap", justifyContent: "center" }}>
                  {form.images.map((imgUrl, i) => (
                    <div key={i} style={{ position: "relative", width: "90px", height: "90px", borderRadius: "8px", overflow: "hidden", border: "2px solid #86efac", boxShadow: "0 2px 6px rgba(0,0,0,0.1)" }}>
                      <img src={imgUrl} alt={`${t("fpmCropPhoto") || "Crop photo"} ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      <button
                        type="button"
                        onClick={() => removeImage(i)}
                        style={{
                          position: "absolute",
                          top: 4,
                          right: 4,
                          background: "rgba(0,0,0,0.65)",
                          color: "#fff",
                          border: "none",
                          borderRadius: "50%",
                          width: "22px",
                          height: "22px",
                          cursor: "pointer",
                          fontSize: "12px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        aria-label="Remove photo"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* SECTION 5B — CROP SHORT VIDEO (30s) */}
          <div
            id="section-crop-short-video"
            style={{
              marginBottom: "22px",
              background: "#fbfdfa",
              border: "1px solid #e2ece0",
              borderRadius: "10px",
              padding: "16px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
              <h4 style={{ margin: 0, color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                🎥 {t("fpmSecCropVideo") || "Section 5B: Crop Short Video"} <span style={{ fontSize: "11px", fontWeight: "normal", color: "#666", textTransform: "none" }}>(Max 30 seconds)</span>
              </h4>
              <span
                style={{
                  fontSize: "11px",
                  background: "#e8f5e9",
                  color: "#1b5e20",
                  padding: "2px 8px",
                  borderRadius: "12px",
                  fontWeight: "600",
                }}
              >
                ⏱️ 30s Max
              </span>
            </div>

            {/* Error banner if any */}
            {videoError && (
              <div
                id="crop-video-error-msg"
                style={{
                  background: "#fee2e2",
                  color: "#991b1b",
                  border: "1px solid #f87171",
                  borderRadius: "8px",
                  padding: "10px 14px",
                  fontSize: "13px",
                  marginBottom: "14px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>⚠️ {videoError}</span>
                <button
                  type="button"
                  onClick={() => setVideoError("")}
                  style={{ background: "none", border: "none", color: "#991b1b", cursor: "pointer", fontWeight: "bold", fontSize: "14px" }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* State 1: Active Live Camera Recording */}
            {isRecording ? (
              <div
                id="camera-recording-container"
                style={{
                  background: "#0f172a",
                  borderRadius: "10px",
                  padding: "14px",
                  textAlign: "center",
                  color: "#fff",
                }}
              >
                {/* Top Status Bar: Pulsing REC + Timer + Progress */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "10px",
                    padding: "0 4px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span
                      style={{
                        display: "inline-block",
                        width: "12px",
                        height: "12px",
                        borderRadius: "50%",
                        background: "#ef4444",
                        boxShadow: "0 0 8px #ef4444",
                      }}
                    />
                    <strong style={{ fontSize: "13px", letterSpacing: "1px", color: "#ef4444" }}>
                      ● REC
                    </strong>
                  </div>
                  <strong style={{ fontSize: "15px", color: recordingSeconds >= 25 ? "#f87171" : "#4ade80" }}>
                    {String(recordingSeconds).padStart(2, "0")}s / 30s
                  </strong>
                </div>

                {/* Progress bar */}
                <div
                  style={{
                    width: "100%",
                    height: "4px",
                    background: "rgba(255,255,255,0.2)",
                    borderRadius: "2px",
                    overflow: "hidden",
                    marginBottom: "12px",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${(recordingSeconds / 30) * 100}%`,
                      background: recordingSeconds >= 25 ? "#ef4444" : "#22c55e",
                      transition: "width 0.3s ease",
                    }}
                  />
                </div>

                {/* Video Stream Element */}
                <div style={{ position: "relative", borderRadius: "8px", overflow: "hidden", background: "#000", maxHeight: "240px" }}>
                  <video
                    ref={videoRecordPreviewRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ width: "100%", height: "240px", objectFit: "cover" }}
                  />
                </div>

                {/* Controls during recording */}
                <div style={{ display: "flex", justifyContent: "center", gap: "12px", marginTop: "14px" }}>
                  <button
                    type="button"
                    id="btn-stop-video-recording"
                    onClick={stopCameraRecording}
                    style={{
                      background: "#ef4444",
                      color: "#fff",
                      border: "none",
                      borderRadius: "8px",
                      padding: "10px 22px",
                      fontWeight: "700",
                      fontSize: "14px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      boxShadow: "0 4px 6px rgba(239, 68, 68, 0.4)",
                    }}
                  >
                    ⏹️ {t("fpmStopRecording") || "Stop Recording"}
                  </button>
                  <button
                    type="button"
                    id="btn-cancel-video-recording"
                    onClick={cancelCameraRecording}
                    style={{
                      background: "rgba(255,255,255,0.2)",
                      color: "#fff",
                      border: "1px solid rgba(255,255,255,0.3)",
                      borderRadius: "8px",
                      padding: "10px 18px",
                      fontWeight: "600",
                      fontSize: "13px",
                      cursor: "pointer",
                    }}
                  >
                    ✕ {t("cancel") || "Cancel"}
                  </button>
                </div>
              </div>
            ) : videoPreviewUrl ? (
              /* State 2: Video Selected / Recorded (Preview Mode) */
              <div
                id="crop-video-preview-card"
                style={{
                  background: "#f0fdf4",
                  border: "1.5px solid #86efac",
                  borderRadius: "10px",
                  padding: "14px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                  <span style={{ fontSize: "13px", fontWeight: "700", color: "#166534", display: "flex", alignItems: "center", gap: "6px" }}>
                    ✅ {videoSourceType === "record" ? "Camera Recording Ready" : "Gallery Video Ready"}
                  </span>
                  <span
                    id="crop-video-duration-badge"
                    style={{
                      fontSize: "12px",
                      background: "#dcfce7",
                      color: "#166534",
                      border: "1px solid #86efac",
                      padding: "2px 8px",
                      borderRadius: "6px",
                      fontWeight: "700",
                    }}
                  >
                    ⏱️ {videoDuration}s / 30s max
                  </span>
                </div>

                <div style={{ borderRadius: "8px", overflow: "hidden", background: "#000", marginBottom: "12px" }}>
                  <video
                    id="crop-video-preview-element"
                    src={videoPreviewUrl}
                    controls
                    playsInline
                    style={{ width: "100%", maxHeight: "220px", display: "block" }}
                  />
                </div>

                {/* Replace / Remove Actions */}
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    id="btn-re-record-video"
                    onClick={startCameraRecording}
                    disabled={submitting}
                    style={{
                      background: "#fff",
                      border: "1px solid #16a34a",
                      color: "#16a34a",
                      borderRadius: "6px",
                      padding: "6px 14px",
                      fontSize: "13px",
                      fontWeight: "600",
                      cursor: "pointer",
                    }}
                  >
                    🎥 {t("fpmRecordAgain") || "Record Again"}
                  </button>
                  <label
                    htmlFor="crop-video-gallery-replace"
                    style={{
                      background: "#fff",
                      border: "1px solid #16a34a",
                      color: "#16a34a",
                      borderRadius: "6px",
                      padding: "6px 14px",
                      fontSize: "13px",
                      fontWeight: "600",
                      cursor: "pointer",
                      display: "inline-block",
                    }}
                  >
                    📁 {t("fpmChooseAnother") || "Choose Another"}
                    <input
                      id="crop-video-gallery-replace"
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v,video/*"
                      onChange={handleGalleryVideo}
                      disabled={submitting}
                      style={{ display: "none" }}
                    />
                  </label>
                  <button
                    type="button"
                    id="btn-remove-crop-video"
                    onClick={removeVideo}
                    disabled={submitting}
                    style={{
                      background: "#fee2e2",
                      border: "1px solid #f87171",
                      color: "#991b1b",
                      borderRadius: "6px",
                      padding: "6px 14px",
                      fontSize: "13px",
                      fontWeight: "600",
                      cursor: "pointer",
                    }}
                  >
                    🗑️ {t("fpmRemoveVideo") || "Remove Video"}
                  </button>
                </div>
              </div>
            ) : (
              /* State 3: Empty State — Offer 2 Options: Record Video or Choose from Gallery */
              <div
                id="crop-video-picker-container"
                style={{
                  background: "#f0fdf4",
                  border: "2px dashed #86efac",
                  borderRadius: "10px",
                  padding: "18px 14px",
                  textAlign: "center",
                }}
              >
                <div style={{ display: "flex", justifyContent: "center", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
                  {/* Option 1: Record Video */}
                  <button
                    type="button"
                    id="btn-start-record-video"
                    onClick={startCameraRecording}
                    disabled={submitting}
                    style={{
                      background: "linear-gradient(135deg, #16a34a, #15803d)",
                      color: "#fff",
                      border: "none",
                      borderRadius: "8px",
                      padding: "10px 18px",
                      fontWeight: "700",
                      fontSize: "14px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      boxShadow: "0 2px 5px rgba(22, 163, 74, 0.3)",
                    }}
                  >
                    <span style={{ fontSize: "18px" }}>🎥</span> {t("fpmRecordVideo") || "Record Video (30s)"}
                  </button>

                  <span style={{ color: "#888", fontSize: "13px", fontWeight: "600" }}>{t("or") || "OR"}</span>

                  {/* Option 2: Choose from Gallery */}
                  <label
                    htmlFor="crop-video-gallery-upload"
                    style={{
                      background: "#fff",
                      color: "#166534",
                      border: "1.5px solid #16a34a",
                      borderRadius: "8px",
                      padding: "9px 18px",
                      fontWeight: "700",
                      fontSize: "14px",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <span style={{ fontSize: "18px" }}>📁</span> {t("fpmChooseFromGallery") || "Choose from Gallery"}
                    <input
                      ref={galleryInputRef}
                      id="crop-video-gallery-upload"
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v,video/*"
                      onChange={handleGalleryVideo}
                      disabled={submitting}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>

                <span style={{ display: "block", color: "#666", fontSize: "12px", marginTop: "10px" }}>
                  MP4, WebM or MOV &middot; Maximum 30 seconds duration &middot; Up to 30MB
                </span>
              </div>
            )}
          </div>

          {/* SECTION 6 — ADDITIONAL NOTES */}
          <div style={{ marginBottom: "22px", background: "#fbfdfa", border: "1px solid #e2ece0", borderRadius: "10px", padding: "16px" }}>
            <h4 style={{ margin: "0 0 14px 0", color: "#2e7d32", fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              📝 {t("fpmSecNotes") || "Section 6: Additional Notes"}
            </h4>
            <div className="field">
              <label className="field-label" htmlFor="additionalNotes" style={{ fontWeight: "600", fontSize: "13px", color: "#333" }}>
                {t("fpmAdditionalNotes") || "Additional Notes"} <span style={{ color: "#777", fontWeight: "normal" }}>(Optional)</span>
              </label>
              <textarea
                id="additionalNotes"
                name="additionalNotes"
                rows="3"
                className="field-input"
                placeholder={t("fpmAdditionalNotesPlaceholder") || "Freshly harvested, organic fertilizer used, etc."}
                value={form.additionalNotes}
                onChange={handleChange}
                disabled={submitting}
                maxLength={500}
                style={{ width: "100%", padding: "10px 12px", borderRadius: "6px", border: "1px solid #ccc", fontFamily: "inherit", resize: "vertical" }}
              />
            </div>
          </div>

          {submitError && (
            <div className="form-error" style={{ background: "#ffebee", color: "#c62828", padding: "10px 14px", borderRadius: "6px", marginBottom: "16px", border: "1px solid #ffcdd2" }}>
              ⚠️ {submitError}
            </div>
          )}

          <div className="produce-form-actions" style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "24px", paddingTop: "16px", borderTop: "1px solid #e8ede8" }}>
            <button type="button" className="btn btn-outline" onClick={closeForm} disabled={submitting} style={{ padding: "8px 20px" }}>
              {t("cancel")}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ padding: "8px 24px", fontWeight: "700" }}>
              {submitting ? (t("fpmSubmitting") || "Publishing...") : (t("fpmPublishProduceListing") || "Publish Produce Listing")}
            </button>
          </div>
        </form>
      )}

      {/* Loading state */}
      {loadState === "loading" && <p className="dash-empty">{t("produceLoading")}</p>}

      {/* API error state */}
      {loadState === "error" && (
        <div className="produce-error" style={{ background: "#ffebee", padding: "16px", borderRadius: "8px", color: "#c62828" }}>
          <p>{t("produceLoadError")}</p>
          <button type="button" className="btn btn-outline" onClick={fetchProduce}>{t("retry")}</button>
        </div>
      )}

      {/* Empty state */}
      {loadState === "ready" && produce.length === 0 && !showForm && (
        <p className="dash-empty" style={{ textAlign: "center", padding: "32px", color: "#666" }}>
          {t("produceEmpty") || "No produce listed yet. Click \"Add Produce\" to list your harvest."}
        </p>
      )}

      {/* Produce List Cards */}
      {loadState === "ready" && produce.length > 0 && (
        <div className="dash-list" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {produce.map((item) => {
            const hasVideo = Boolean(item.videoUrl || item.cropVideoUrl);
            const itemId = item.id || item._id;
            const isVideoOpen = expandedVideoId === itemId;

            return (
              <div
                className="dash-row"
                key={itemId}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  padding: "16px",
                  background: "#ffffff",
                  border: "1px solid #e5e7eb",
                  borderRadius: "10px",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: "16px", width: "100%" }}>
                  {/* Media Thumbnail */}
                  {item.images && item.images.length > 0 ? (
                    <img
                      src={item.images[0]}
                      alt={item.cropName}
                      style={{ width: "76px", height: "76px", borderRadius: "8px", objectFit: "cover", flexShrink: 0, border: "1px solid #e0e0e0" }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "76px",
                        height: "76px",
                        borderRadius: "8px",
                        background: "#e8f5e9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "32px",
                        flexShrink: 0,
                        border: "1px solid #c8e6c9",
                      }}
                    >
                      🌾
                    </div>
                  )}

                  <span className="dash-row-main" style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "17px", color: "#1b5e20" }}>{item.cropName}</strong>
                      {item.variety && (
                        <span style={{ color: "#555", fontSize: "14px" }}>({item.variety})</span>
                      )}
                      {/* Availability Badge */}
                      <span
                        style={{
                          background: item.availability === "Coming Soon" ? "#fffbeb" : "#ecfdf5",
                          border: `1px solid ${item.availability === "Coming Soon" ? "#fde68a" : "#a7f3d0"}`,
                          color: item.availability === "Coming Soon" ? "#b45309" : "#065f46",
                          padding: "2px 8px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: "700",
                        }}
                      >
                        {item.availability === "Coming Soon" ? (t("fpmComingSoon") || "Coming Soon") : (t("fpmReadyToSell") || "Ready to Sell")}
                      </span>

                      {/* Video Badge */}
                      {hasVideo && (
                        <span
                          style={{
                            background: "#f0fdf4",
                            border: "1px solid #86efac",
                            color: "#166534",
                            padding: "2px 8px",
                            borderRadius: "6px",
                            fontSize: "12px",
                            fontWeight: "700",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          🎥 Video
                        </span>
                      )}
                    </div>
                    
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px", fontSize: "13px", color: "#374151", alignItems: "center" }}>
                      <span>📦 <strong>{t("qtyLabel") || "Qty"}:</strong> {item.quantity} {item.unit}</span>
                      <span style={{ color: "#2e7d32", fontWeight: "700" }}>💰 <strong>{t("priceLabel") || "Price"}:</strong> {fmtPrice(item.expectedPrice)}</span>
                      
                      {/* Transparent Quality Grade Badges */}
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#f8fafc", padding: "3px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                        <span style={{ fontWeight: 600, color: "#1f2937" }}>
                          👨‍🌾 {t("farmerDeclaredGradeLabel") || "Farmer"}: <strong>{formatGradeDisplay(item.farmerDeclaredGrade || item.qualityGrade)}</strong>
                        </span>
                        <span style={{ color: "#94a3b8" }}>|</span>
                        <span style={{ fontWeight: 600, color: (item.aiQualityGrade && item.aiQualityGrade !== "Not Inspected") ? "#166534" : "#64748b" }}>
                          🤖 AI: <strong>{formatGradeDisplay(item.aiQualityGrade || item.aiAssessment?.grade || "Not Inspected")}</strong>
                        </span>
                        {(item.aiQualityGrade && item.aiQualityGrade !== "Not Inspected") ? (
                          <span
                            style={{
                              fontSize: "11px",
                              padding: "1px 6px",
                              borderRadius: "4px",
                              fontWeight: 700,
                              background: (item.aiAssessment?.status === "Verified" || String(item.farmerDeclaredGrade || item.qualityGrade).replace(/^grade\s*/i, "").toUpperCase() === String(item.aiQualityGrade).replace(/^grade\s*/i, "").toUpperCase()) ? "#dcfce7" : "#fef3c7",
                              color: (item.aiAssessment?.status === "Verified" || String(item.farmerDeclaredGrade || item.qualityGrade).replace(/^grade\s*/i, "").toUpperCase() === String(item.aiQualityGrade).replace(/^grade\s*/i, "").toUpperCase()) ? "#166534" : "#92400e",
                              border: `1px solid ${(item.aiAssessment?.status === "Verified" || String(item.farmerDeclaredGrade || item.qualityGrade).replace(/^grade\s*/i, "").toUpperCase() === String(item.aiQualityGrade).replace(/^grade\s*/i, "").toUpperCase()) ? "#86efac" : "#fcd34d"}`,
                            }}
                          >
                            {(item.aiAssessment?.status === "Verified" || String(item.farmerDeclaredGrade || item.qualityGrade).replace(/^grade\s*/i, "").toUpperCase() === String(item.aiQualityGrade).replace(/^grade\s*/i, "").toUpperCase()) ? "Verified" : "Mismatch"}
                          </span>
                        ) : (
                          <span style={{ fontSize: "11px", padding: "1px 6px", borderRadius: "4px", background: "#f1f5f9", color: "#64748b", border: "1px solid #cbd5e1" }}>
                            Not Inspected
                          </span>
                        )}
                      </div>
                      {item.harvestDate && (
                        <span style={{ color: "#6b7280" }}>🗓️ {fmtDate(item.harvestDate)}</span>
                      )}
                      {item.location && (
                        <span style={{ color: "#6b7280" }}>
                          📍 {item.location}
                          {(item.latitude !== null && item.latitude !== undefined && item.longitude !== null && item.longitude !== undefined) && (
                            <span style={{ marginLeft: "4px", fontSize: "11px", color: "#166534", fontWeight: 600 }}>
                              (🛰️ {Number(item.latitude).toFixed(2)}°, {Number(item.longitude).toFixed(2)}°)
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {/* Additional Notes display */}
                    {item.additionalNotes && (
                      <div style={{ marginTop: "6px", fontSize: "13px", color: "#4b5563", background: "#f9fafb", padding: "4px 8px", borderRadius: "4px", borderLeft: "3px solid #10b981" }}>
                        📝 <em>{item.additionalNotes}</em>
                      </div>
                    )}

                    {/* Historical Booked Slot Badge if present on older listings */}
                    {item.slotBooking && item.slotBooking.slotDate && (
                      <div style={{ background: "#e3f2fd", border: "1px solid #bbdefb", color: "#1565c0", borderRadius: "6px", padding: "3px 8px", marginTop: "6px", fontSize: "12px", display: "inline-block" }}>
                        📅 <strong>{t("fpmBookedSlot") || "Slot"}:</strong> {fmtDate(item.slotBooking.slotDate)} &middot; {item.slotBooking.slotTime} ({item.slotBooking.slotType})
                      </div>
                    )}
                  </span>

                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "8px" }}>
                    <span className={`dash-badge dash-badge-${String(item.status || "available").toLowerCase()}`}>
                      {item.status === "available" ? t("statusAvailable") : item.status === "reserved" ? t("statusReserved") : item.status === "expired" ? t("statusExpired") : String(item.status || "available").toUpperCase()}
                    </span>
                    <button
                      type="button"
                      id={`btn-manage-slots-${itemId}`}
                      onClick={() => setSlotsModalProduceItem(item)}
                      style={{
                        background: "#f0fdf4",
                        color: "#166534",
                        border: "1px solid #86efac",
                        cursor: "pointer",
                        fontSize: "12px",
                        fontWeight: "700",
                        padding: "4px 10px",
                        borderRadius: "6px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        whiteSpace: "nowrap",
                      }}
                    >
                      🕒 Slots ({Array.isArray(item.availableSlots) ? item.availableSlots.length : 0})
                    </button>
                    {hasVideo && (
                      <button
                        type="button"
                        onClick={() => setExpandedVideoId(isVideoOpen ? null : itemId)}
                        style={{
                          background: isVideoOpen ? "#166534" : "#e8f5e9",
                          color: isVideoOpen ? "#fff" : "#166534",
                          border: "1px solid #86efac",
                          cursor: "pointer",
                          fontSize: "12px",
                          fontWeight: "700",
                          padding: "4px 10px",
                          borderRadius: "6px",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        🎥 {isVideoOpen ? "Hide Video" : "Watch Video"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(itemId)}
                      style={{ background: "none", border: "none", color: "#c62828", cursor: "pointer", fontSize: "13px", fontWeight: "600", padding: "4px 8px", borderRadius: "4px" }}
                    >
                      🗑️ {t("fpmDelete") || "Delete"}
                    </button>
                  </div>
                </div>

                {/* Expandable Video Player for Farmer's Own Produce Listing */}
                {hasVideo && isVideoOpen && (
                  <div
                    style={{
                      background: "#000",
                      borderRadius: "8px",
                      overflow: "hidden",
                      marginTop: "6px",
                      border: "1px solid #86efac",
                      maxWidth: "420px",
                    }}
                  >
                    <div style={{ background: "#166534", color: "#fff", padding: "4px 10px", fontSize: "11px", fontWeight: "700" }}>
                      🎥 Farm Crop Video (Recorded by you)
                    </div>
                    <video
                      src={item.videoUrl || item.cropVideoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      style={{ width: "100%", maxHeight: "200px", display: "block" }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Farmer Produce Communication Slots Modal */}
      {slotsModalProduceItem && (
        <FarmerProduceSlotsModal
          produceItem={slotsModalProduceItem}
          onClose={() => setSlotsModalProduceItem(null)}
          onSlotsUpdated={(updatedSlots) => {
            setProduce((prev) =>
              prev.map((p) =>
                (p.id === slotsModalProduceItem.id || p._id === slotsModalProduceItem._id)
                  ? { ...p, availableSlots: updatedSlots }
                  : p
              )
            );
          }}
        />
      )}
    </section>
  );
}
