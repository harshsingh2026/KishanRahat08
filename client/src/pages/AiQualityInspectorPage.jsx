import React, { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { gradeCropQuality } from "../api/ai.js";

const CROPS = [
  "Tomato", "Wheat", "Rice/Paddy", "Onion", "Potato",
  "Sugarcane", "Cotton", "Soybean", "Gram/Chana", "Maize",
  "Mango", "Banana", "Garlic", "Ginger", "Turmeric", "Chilli", "Mustard"
];

const GRADE_CONFIG = {
  A: {
    label: "Grade A",
    subtitle: "High Quality",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    headerBg: "bg-emerald-50 border-emerald-200",
    textColor: "text-emerald-800",
    icon: "🌟",
  },
  B: {
    label: "Grade B",
    subtitle: "Standard Market Quality",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300",
    headerBg: "bg-blue-50 border-blue-200",
    textColor: "text-blue-800",
    icon: "✅",
  },
  C: {
    label: "Grade C",
    subtitle: "Secondary / Processing Quality",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    headerBg: "bg-amber-50 border-amber-200",
    textColor: "text-amber-800",
    icon: "⚠️",
  },
  REJECTED: {
    label: "Rejected",
    subtitle: "Unfit or Insufficient Image",
    badgeClass: "bg-red-100 text-red-800 border-red-300",
    headerBg: "bg-red-50 border-red-200",
    textColor: "text-red-800",
    icon: "❌",
  },
};

export default function AiQualityInspectorPage() {
  const [selectedCrop, setSelectedCrop] = useState("Tomato");
  const [imageFile, setImageFile] = useState(null);
  const [imageSrc, setImageSrc] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const fileInputRef = useRef(null);

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        alert("Please upload a valid image file.");
        return;
      }
      setImageFile(file);
      const url = URL.createObjectURL(file);
      setImageSrc(url);
      setResult(null);
      setError(null);
    }
  };

  const handleClearImage = () => {
    setImageFile(null);
    setImageSrc(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const analyzeImage = async () => {
    if (isAnalyzing || !imageFile) {
      if (!imageFile) setError("Please select a crop photo to analyze.");
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const response = await gradeCropQuality(selectedCrop, imageFile);

      if (!response.ok) {
        let errorMsg = response.data?.message;
        if (!errorMsg) {
          if (response.status === 429) {
            errorMsg = "Gemini rate limit reached. Please wait a moment and try again.";
          } else if (response.status === 503) {
            errorMsg = "Gemini service is temporarily unavailable. Please try again.";
          } else if (response.status === 504) {
            errorMsg = "Gemini analysis took too long. Please try again.";
          } else if (response.status === 408) {
            errorMsg = "AI vision request timed out. Please try again.";
          } else if (response.status === 401 || response.status === 403) {
            errorMsg = "Gemini authentication failed. Please check the server configuration.";
          } else if (response.status === 400) {
            errorMsg = "Invalid image analysis request.";
          } else {
            errorMsg = "AI vision analysis failed. Please try again.";
          }
        }
        setError(errorMsg);
        setIsAnalyzing(false);
        return;
      }

      const data = response.data;
      setResult(data);
    } catch (err) {
      console.error("AI Quality Inspection Error:", err);
      setError("AI vision analysis failed. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const isVerifiedProduce = Boolean(result && result.isProduce && result.matchesSelectedCrop);
  const gradeKey = result?.qualityAssessment?.grade || "REJECTED";
  const gradeInfo = GRADE_CONFIG[gradeKey] || GRADE_CONFIG.REJECTED;

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center">
              <Link to="/farmer/dashboard" className="text-gray-500 hover:text-gray-700 mr-4 transition-colors">
                <span className="text-xl">←</span>
              </Link>
              <span className="text-xl text-green-600 mr-2">📊</span>
              <h1 className="text-xl font-bold text-gray-900 tracking-tight">AI Quality Inspector</h1>
            </div>
            <div className="text-sm text-gray-500 hidden sm:block font-medium">
              Google Gemini Multimodal Vision
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-gray-900 mb-6 flex items-center">
              <span className="text-xl mr-2 text-green-600">📷</span>
              Upload Produce Photo
            </h2>

            <div className="space-y-6">
              {/* Crop Selection */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Select Crop Type
                </label>
                <select
                  value={selectedCrop}
                  onChange={(e) => {
                    setSelectedCrop(e.target.value);
                    setResult(null);
                    setError(null);
                  }}
                  className="w-full sm:w-1/2 p-3 border border-gray-300 rounded-xl shadow-sm focus:ring-2 focus:ring-green-500 focus:border-green-500 transition-all bg-gray-50 hover:bg-white"
                >
                  {CROPS.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              {/* Image Uploader */}
              <div 
                className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all duration-200 ${
                  imageSrc ? 'border-green-200 bg-green-50/30' : 'border-gray-300 hover:border-green-400 hover:bg-green-50/10'
                }`}
              >
                {imageSrc ? (
                  <div className="flex flex-col items-center">
                    <div className="relative group">
                      <img 
                        src={imageSrc} 
                        alt="Crop Preview" 
                        className="max-h-64 object-contain rounded-lg shadow-md mb-4 transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <button 
                        onClick={handleClearImage}
                        className="absolute -top-3 -right-3 bg-red-100 text-red-600 rounded-full p-2 hover:bg-red-200 shadow-sm transition-colors"
                        title="Remove photo"
                      >
                        <span className="text-xl">❌</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="bg-green-100 p-4 rounded-full mb-4">
                      <span className="text-3xl text-green-600">🖼️</span>
                    </div>
                    <p className="text-gray-700 font-medium mb-1">Click to upload photo</p>
                    <p className="text-gray-500 text-sm mb-4">JPEG, PNG, WebP up to 10MB</p>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-6 py-2.5 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 shadow-sm transition-colors flex items-center"
                    >
                      <span className="mr-2">⬆️</span>
                      Select Image
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                />
              </div>

              {/* Error Message */}
              {error && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start">
                  <span className="mr-2 text-lg">⚠️</span>
                  <div className="flex-1">{error}</div>
                </div>
              )}

              {/* Action Button */}
              {imageSrc && !result && (
                <div className="flex justify-center pt-4">
                  <button
                    onClick={analyzeImage}
                    disabled={isAnalyzing}
                    className={`flex items-center px-8 py-3 rounded-xl text-white font-semibold shadow-md transition-all ${
                      isAnalyzing 
                        ? 'bg-green-400 cursor-not-allowed' 
                        : 'bg-green-600 hover:bg-green-700 hover:shadow-lg hover:-translate-y-0.5'
                    }`}
                  >
                    {isAnalyzing ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Analyzing crop with AI Vision...
                      </>
                    ) : (
                      <>
                        <span className="mr-2">📊</span>
                        Analyze Quality
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Real Gemini Verification & Quality Assessment Section */}
        {result && (
          <div className="mt-8 rounded-2xl border overflow-hidden shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-500 border-gray-200 bg-white">
            {/* Case 1: Non-Produce Rejection */}
            {result.isProduce === false ? (
              <div className="px-6 py-4 border-b bg-red-50 border-red-200 flex items-center justify-between">
                <div className="flex items-center">
                  <span className="text-3xl mr-3 text-red-600">❌</span>
                  <div>
                    <h3 className="text-xl font-bold text-red-700">Non-Produce Image Detected</h3>
                    <p className="text-sm text-red-600 font-medium">Image does not appear to contain a valid agricultural product.</p>
                  </div>
                </div>
              </div>
            ) : result.matchesSelectedCrop === false ? (
              /* Case 2: Crop Mismatch */
              <div className="px-6 py-4 border-b bg-amber-50 border-amber-200 flex items-center justify-between">
                <div className="flex items-center">
                  <span className="text-3xl mr-3 text-amber-600">⚠️</span>
                  <div>
                    <h3 className="text-xl font-bold text-amber-800">Crop Mismatch Detected</h3>
                    <p className="text-sm text-amber-700 font-medium">The uploaded image does not match the selected crop.</p>
                  </div>
                </div>
              </div>
            ) : (
              /* Case 3: Verified Produce & Quality Assessment */
              <div className={`px-6 py-4 border-b ${gradeInfo.headerBg} flex items-center justify-between`}>
                <div className="flex items-center">
                  <span className="text-3xl mr-3">{gradeInfo.icon}</span>
                  <div>
                    <h3 className={`text-xl font-bold ${gradeInfo.textColor}`}>AI-Assisted Crop Quality Assessment</h3>
                    <p className="text-sm text-gray-600 font-medium">Authentic {selectedCrop} verified and visually evaluated.</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className={`inline-flex items-center px-4 py-1.5 rounded-full text-base font-bold border ${gradeInfo.badgeClass}`}>
                    {gradeInfo.label} ({gradeInfo.subtitle})
                  </span>
                </div>
              </div>
            )}
            
            {/* Details Body */}
            <div className="p-6 sm:p-8 space-y-6 bg-white">
              {/* Quality Details (Shown ONLY if isProduce && matchesSelectedCrop) */}
              {isVerifiedProduce && result.qualityAssessment && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-xs uppercase tracking-wider font-semibold text-gray-500 mb-1">Quality Assessment Summary</h4>
                    <p className="text-gray-900 text-base leading-relaxed bg-gray-50 p-4 rounded-xl border border-gray-100">
                      {result.qualityAssessment.reasons || result.analysis}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                      <div className="text-xs uppercase tracking-wider font-semibold text-gray-500 mb-1">Freshness Assessment</div>
                      <div className="text-sm text-gray-800">{result.qualityAssessment.freshnessAssessment || "Standard"}</div>
                    </div>
                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                      <div className="text-xs uppercase tracking-wider font-semibold text-gray-500 mb-1">Visible Defects</div>
                      <div className="text-sm text-gray-800">{result.qualityAssessment.visibleDefects || "None significant observed"}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Visual Analysis (Shown for all cases) */}
              <div>
                <h4 className="text-xs uppercase tracking-wider font-semibold text-gray-500 mb-1">AI Visual Evidence</h4>
                <p className="text-gray-700 text-sm leading-relaxed">{result.analysis || "Analysis complete."}</p>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-gray-100">
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                  <div className="text-sm text-gray-500 mb-1">Selected Crop</div>
                  <div className="font-semibold text-gray-900">{selectedCrop}</div>
                </div>
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                  <div className="text-sm text-gray-500 mb-1">Detected Produce</div>
                  <div className="font-semibold text-gray-900">{result.detectedCrop || "None"}</div>
                </div>
              </div>

              {/* Disclaimer */}
              {isVerifiedProduce && (
                <div className="text-xs text-gray-400 italic pt-2 border-t border-gray-100">
                  * Note: This AI-assisted visual quality grading is based on photograph clarity and observable features. It does not replace a physical laboratory certification.
                </div>
              )}
              
              <div className="flex justify-end pt-4">
                <button
                  onClick={handleClearImage}
                  className="px-5 py-2 text-sm font-medium text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Analyze Another Photo
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
