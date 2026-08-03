import React, { useState, useEffect, useRef } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import StepOneForm from '../components/StepOneForm';
import StepTwoForm from '../components/StepTwoForm';
import BasicDetailsSummary from '../components/BasicDetailsSummary';
import BackgroundAnimation from '../components/BackgroundAnimation';
import ProgressBar from '../components/ProgressBar';
import ConfirmDialog from '../components/ConfirmDialog';
import OtpModal from '../components/OtpModal';
import useOtpVerification from '../hooks/useOtpVerification';
import { uploadImage, submitOwnerListing } from '../utils/api';
import { isValidMobileNumber } from '../utils/phone';

const INITIAL_STEP_ONE = {
  category: '',
  ownerName: '',
  subType: '',
  area: '',
  premiseName: '',
  description: '',
  mobileNumber: '',
  images: []
};

const INITIAL_STEP_TWO = {
  title: '',
  rentValue: '',
  bhk: '',
  furnishedType: '',
  sqFt: '',
  unitType: '',
  address: '',
  area: '',
  nearby: '',
  city: '',
  age: '',
  tenant: '',
  facing: '',
  totalFloors: '',
  brokerage: '',
  balconies: '',
  washroom: '',
  description: '',
  userType: '',
  unitNo: '',
  floorNo: '',
  parking: '',
  images: []
};

const Page = () => {
  // --- State Management ---

  // Step 1 State
  const [stepOneData, setStepOneData] = useState({
    category: '',
    ownerName: '',
    subType: '',
    area: '',
    premiseName: '',
    description: '',
    mobileNumber: ''
  });

  // Step 2 State
  const [stepTwoData, setStepTwoData] = useState({
    title: '',
    rentValue: '',
    bhk: '',
    furnishedType: '',
    sqFt: '',
    unitType: '',
    address: '',
    area: '',
    nearby: '',
    city: '',
    age: '',
    tenant: '',
    facing: '',
    totalFloors: '',
    brokerage: '',
    balconies: '',
    washroom: '',
    description: '',
    userType: '',
    unitNo: '',
    floorNo: '',
    parking: ''
  });

  // Flow Control State
  const [isStepOneUploaded, setIsStepOneUploaded] = useState(false);
  const [showStepTwo, setShowStepTwo] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Submit Confirmation State
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Errors
  const [errors, setErrors] = useState({});

  // Mobile verification. The verifyToken lives inside this hook (in memory only)
  // and is handed back only while it still matches the number in the form.
  const otpFlow = useOtpVerification();
  const mobileInputRef = useRef(null);
  const [focusMobileNumber, setFocusMobileNumber] = useState(false);

  // "Edit number" from the OTP modal has to wait for Step 1 to be back on screen
  // before the field can take focus.
  useEffect(() => {
    if (!focusMobileNumber || showStepTwo) return;
    const id = setTimeout(() => {
      const el = mobileInputRef.current;
      if (el) {
        el.focus();
        el.select?.();
      }
      setFocusMobileNumber(false);
    }, 50);
    return () => clearTimeout(id);
  }, [focusMobileNumber, showStepTwo]);

  // --- Handlers ---

  const processImages = async (images) => {
    if (!images || images.length === 0) return [];

    const processedImages = await Promise.all(images.map(async (img) => {
      // If it has a URL, it's already uploaded or a remote image
      if (img.url) {
        return {
          originalName: img.originalName || img.name || "image.png",
          url: img.url,
          type: img.type || "image"
        };
      }

      // If it has a 'file' property (from our local change in ImageUploader), upload it
      if (img.file) {
        try {
          const uploaded = await uploadImage(img.file);
          return uploaded;
        } catch (error) {
          console.error("Failed to upload image:", img.originalName, error);
          return null; // or handle error appropriately
        }
      }
      
      return null;
    }));

    return processedImages.filter(img => img !== null);
  };

  const handleStepOneChange = (e) => {
    const { name, value } = e.target;

    setStepOneData(prev => ({
      ...prev,
      [name]: value
    }));

    // The verifyToken is bound to the number it was issued for. The moment the
    // number moves away from it, drop it so the next submit re-verifies instead
    // of listing under the previously verified number.
    if (name === 'mobileNumber') {
      otpFlow.syncNumber(value);
    }

    if (isStepOneUploaded) {
      setIsStepOneUploaded(false);
      setShowStepTwo(false);
    }

    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: null }));
    }
  };

  /**
   * Every POST to /owner/owner-listing goes through here.
   *
   * The endpoint is gated on a verifyToken, so: validate -> reuse the token if it
   * still belongs to the number in the form, otherwise send an OTP and hand over
   * to the modal. Once the OTP checks out the listing goes out on its own - the
   * user never presses Submit twice. The payload is built once and reused, so a
   * re-verification does not re-upload the images.
   */
  const submitListingWithVerification = async ({ buildPayload, onSuccess, failMessage }) => {
      if (isSubmitting) return;
      if (!validateStepOne()) {
          toast.error("Please complete the basic details first.");
          setShowConfirm(false);
          if (showStepTwo) handleUnlock();
          return;
      }

      setIsSubmitting(true);

      let payload;
      try {
          payload = await buildPayload();
      } catch (error) {
          console.error("Error preparing listing:", error);
          toast.error(failMessage);
          setIsSubmitting(false);
          return;
      }

      const postListing = async (verifyToken) => {
          setIsSubmitting(true);
          try {
              const { ok, status, data } = await submitOwnerListing(payload, verifyToken);

              if (ok) {
                  onSuccess(data);
                  return;
              }

              // The token died while the user was lingering - back to the modal
              // rather than a dead end error. 401 on this endpoint only ever
              // means verificationRequired.
              if (status === 401) {
                  toast.error(data.message || "Verification expired. Please verify your number again.");
                  const { opened, message } = await otpFlow.start(stepOneData.mobileNumber, postListing);
                  if (!opened && message) toast.error(message);
                  return;
              }

              toast.error(data.message || failMessage);
          } catch (error) {
              console.error("Error submitting listing:", error);
              toast.error(failMessage);
          } finally {
              setIsSubmitting(false);
          }
      };

      const existingToken = otpFlow.tokenFor(stepOneData.mobileNumber);
      if (existingToken) {
          await postListing(existingToken);
          return;
      }

      const { opened, message } = await otpFlow.start(stepOneData.mobileNumber, postListing);
      setIsSubmitting(false);

      if (opened) {
          // The OTP modal owns the flow from here.
          setShowConfirm(false);
      } else if (message) {
          // 400 (bad number) or 502 (SMS provider down). Never resent on its own.
          toast.error(message);
      }
  };

  const buildDraftPayload = async () => {
        const processedImages = await processImages(stepOneData.images || []);
        
        // Update state with uploaded images to avoid re-uploading
        if (processedImages.length > 0) {
            setStepOneData(prev => ({
                ...prev,
                images: processedImages
            }));
        }

        const payload = {
            categories: stepOneData.category || "Owner Listing", // Save Property Category
            data: {
                title: stepOneData.premiseName || "Draft Listing", // Fallback for draft
                type: stepOneData.category, // Save Property Category
                rent: "0", // Default for draft
                rentValue: 0,
                bhk: "",
                furnishedType: "",
                sqFt:  "",
                address: "",
                area: stepOneData.area || "",
                nearby: "",
                city: "",
                status: "Owner",
                age: "",
                tenant: "",
                facing: "",
                totalFloors: "",
                brokerage: "",
                balconies: "",
                washroom: "",
                description: stepOneData.description,
                userType: "Owner",
                unitType: stepOneData.subType,
                unitNo: "",
                floorNo: "",
                propertyCurrentStatus: "Available",
                parking: "",
                name: stepOneData.ownerName,
                number: stepOneData.mobileNumber,
                remark: "",
                images: processedImages
            }
        };

        return payload;
  };

  const handleSaveDraft = () => submitListingWithVerification({
      buildPayload: buildDraftPayload,
      failMessage: "Failed to save draft.",
      onSuccess: () => {
          toast.success("Draft saved successfully!");
          // setIsStepOneUploaded(true); // Don't lock on draft save
      }
  });

  const handleStepTwoChange = (e) => {
    const { name, value } = e.target;
    setStepTwoData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const validateStepOne = () => {
    const newErrors = {};
    if (!stepOneData.category) newErrors.category = "Category is required";
    if (!stepOneData.ownerName) newErrors.ownerName = "Owner Name is required";
    if (!stepOneData.subType) newErrors.subType = "Sub Type is required";
    if (!stepOneData.mobileNumber) newErrors.mobileNumber = "Mobile Number is required";
    else if (!isValidMobileNumber(stepOneData.mobileNumber)) newErrors.mobileNumber = "Enter a valid 10 digit mobile number";
    if (!stepOneData.description) newErrors.description = "Description is required";

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Opens the confirmation popup instead of submitting straight away
  const handleSubmitClick = () => {
      if (isSubmitting) return;
      setShowConfirm(true);
  };

  // Clears every field so a fresh listing can be started
  const resetForm = () => {
      // Release any local object URLs created for image previews
      [...(stepOneData.images || []), ...(stepTwoData.images || [])].forEach(img => {
          if (img && img.preview) URL.revokeObjectURL(img.preview);
      });

      setStepOneData({ ...INITIAL_STEP_ONE });
      setStepTwoData({ ...INITIAL_STEP_TWO });
      setErrors({});
      setIsStepOneUploaded(false);
      setShowStepTwo(false);
      // The verifyToken is single purpose - it dies with the listing it created.
      otpFlow.reset();
      window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildListingPayload = async () => {
          // Process images from both steps
          const stepOneImages = stepOneData.images || [];
          const stepTwoImages = stepTwoData.images || [];
          const allImages = [...stepOneImages, ...stepTwoImages];

          const processedImages = await processImages(allImages);

          // Optionally update state, though we are submitting now so maybe not strictly necessary
          // unless submission fails and user wants to try again without re-uploading.
          // Since we merged them, it's a bit tricky to split back, but for now let's just use the processed list for payload.

          const payload = {
              categories: stepOneData.category || "Owner Listing", // Save Property Category
              data: {
                  title: stepTwoData.title,
                  type: stepOneData.category, // Save Property Category
                  rent: `₹${stepTwoData.rentValue || 0}`,
                  rentValue: Number(stepTwoData.rentValue) || 0,
                  bhk: stepTwoData.bhk,
                  furnishedType: stepTwoData.furnishedType,
                  sqFt: stepTwoData.sqFt,
                  address: stepTwoData.address,
                  area: stepOneData.area, // Using area from Step 1 as per logic, or Step 2 if available
                  nearby: stepTwoData.nearby,
                  city: stepTwoData.city,
                  status: stepTwoData.userType || "Owner",
                  age: stepTwoData.age,
                  tenant: stepTwoData.tenant,
                  facing: stepTwoData.facing,
                  totalFloors: stepTwoData.totalFloors,
                  brokerage: stepTwoData.brokerage,
                  balconies: stepTwoData.balconies,
                  washroom: stepTwoData.washroom,
                  description: stepTwoData.description,
                  userType: stepTwoData.userType,
                  unitType: stepOneData.subType, // Mapping Step 1 subType (e.g. Apartment) to unitType
                  unitNo: stepTwoData.unitNo,
                  floorNo: stepTwoData.floorNo,
                  propertyCurrentStatus: "Available",
                  parking: stepTwoData.parking,
                  name: stepOneData.ownerName,
                  number: stepOneData.mobileNumber,
                  remark: stepTwoData.remark || "",
                  images: processedImages
              }
          };

          return payload;
  };

  const handleSubmitListing = () => submitListingWithVerification({
      buildPayload: buildListingPayload,
      failMessage: "Failed to submit listing.",
      onSuccess: () => {
          toast.success("Listing submitted successfully!");
          setShowConfirm(false);
          resetForm();
      }
  });

  // Closes the OTP modal, brings Step 1 back and drops the cursor in the number
  // field so a mistyped number can be fixed without hunting for it.
  const handleEditNumberFromOtp = () => {
      otpFlow.close();
      setShowConfirm(false);
      if (showStepTwo || isStepOneUploaded) handleUnlock();
      setFocusMobileNumber(true);
  };

  const handleShowStepTwo = () => {
    if (!validateStepOne()) return;

    // Parse Area Size from Step 1
    let extractedSqFt = '';
    let extractedUnit = '';

    if (stepOneData.area) {
      const areaStr = stepOneData.area.toString();
      const numMatch = areaStr.match(/^(\d+(\.\d+)?)/);
      if (numMatch) {
        extractedSqFt = numMatch[1];
      }

      const lowerArea = areaStr.toLowerCase();
      if (lowerArea.includes('yard')) extractedUnit = 'Sq Yard';
      else if (lowerArea.includes('meter') || lowerArea.includes('mtr')) extractedUnit = 'Sq Meter';
      else if (lowerArea.includes('acre')) extractedUnit = 'Acre';
      else if (lowerArea.includes('guntha')) extractedUnit = 'Guntha';
    }

    setStepTwoData(prev => ({
      ...prev,
      name: stepOneData.ownerName,
      number: stepOneData.mobileNumber,
      type: stepOneData.category,
      description: stepOneData.description,

      // Dynamic Data Sync: Auto-fill if provided in Step 1, otherwise keep existing/empty
      title: stepOneData.premiseName || prev.title || '',
      sqFt: extractedSqFt || prev.sqFt || '',
      unitType: extractedSqFt ? extractedUnit : (prev.unitType || '')
    }));

    // No artificial delay needed
    setShowStepTwo(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveAndContinue = async () => {
    if (!validateStepOne()) return;

    // If already uploaded, just move
    if (isStepOneUploaded) {
      handleShowStepTwo();
      return;
    }

    // Else upload then move
    setIsLoading(true);
    try {
        const processedImages = await processImages(stepOneData.images || []);
        
        // Update state with uploaded images
        if (processedImages.length > 0) {
            setStepOneData(prev => ({
                ...prev,
                images: processedImages
            }));
        }
        
        setIsStepOneUploaded(true);
        handleShowStepTwo();
    } catch (error) {
        console.error("Error processing images:", error);
        toast.error("Failed to upload images, but continuing...");
        handleShowStepTwo(); // Continue anyway? Or block? Better to continue but warn.
    } finally {
        setIsLoading(false);
    }
  };

  const handleUnlock = () => {
    setIsStepOneUploaded(false);
    setShowStepTwo(false);
    // Smooth scroll back to top if needed
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen relative text-gray-800 font-sans selection:bg-indigo-100 selection:text-indigo-700">
      <Toaster position="top-center" reverseOrder={false} />
      <BackgroundAnimation />
      {/* Header Section */}
      <div className="w-full mt-4 px-4">
        <div className="
    bg-indigo-700 text-white
    py-3
    text-center
    rounded-3xl
    shadow-xl 
    transition-all duration-500
    max-w-4xl mx-auto
  ">
          <h1 className="text-xl font-bold tracking-tight mb-1">
            Add Owner Listing
          </h1>

          <p className="text-indigo-200 text-xs max-w-xl mx-auto opacity-90">
            List your property in just a few simple steps.
          </p>
              {/* Progress Bar */}
        <ProgressBar currentStep={showStepTwo ? 2 : 1} />
        </div>
        
      </div>


      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-20 pb-20">

    

        {/* Layout Switcher */}
        {!showStepTwo ? (
          // CENTERED LAYOUT (STEP 1)
          <div className="max-w-4xl mx-auto transition-all duration-500 ease-in-out">
            <StepOneForm
              data={stepOneData}
              onChange={handleStepOneChange}
              errors={errors}
              isLocked={isStepOneUploaded}
              onSaveDraft={handleSaveDraft}
              onSaveAndContinue={handleSaveAndContinue}
              isUploading={isLoading || isSubmitting}
              isUploaded={isStepOneUploaded}
              onUnlock={handleUnlock}
              mobileInputRef={mobileInputRef}
            />
          </div>
        ) : (
          // SPLIT LAYOUT (STEP 2)
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 transition-all duration-500 ease-in-out">

            {/* Sidebar (Left) - Basic Details Summary */}
            <div className="lg:col-span-4 xl:col-span-3">
              <BasicDetailsSummary
                data={stepOneData}
                onEdit={handleUnlock}
              />
            </div>

            {/* Main Content (Right) - Step 2 Form */}
            <div className="lg:col-span-8 xl:col-span-9">
              <div id="step-2-container">
                <StepTwoForm
                  data={{
                    ...stepTwoData,
                    name: stepOneData.ownerName,
                    number: stepOneData.mobileNumber,
                    type: stepOneData.category,
                    onSubmit: handleSubmitClick
                  }}
                  onChange={handleStepTwoChange}
                  errors={errors}
                  isSubmitting={isSubmitting}
                />
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Submit Confirmation Popup */}
      <ConfirmDialog
        isOpen={showConfirm}
        title="Submit this listing?"
        message="Please review the details before submitting. Once confirmed, the listing will be created and the form will be cleared."
        confirmText="Confirm"
        cancelText="Cancel"
        isLoading={isSubmitting}
        onConfirm={handleSubmitListing}
        onCancel={() => {
          if (isSubmitting) return;
          setShowConfirm(false);
        }}
      />

      {/* Mobile verification - the listing endpoint is gated behind this */}
      <OtpModal
        isOpen={otpFlow.isOpen}
        number={otpFlow.number}
        message={otpFlow.message}
        attemptsLeft={otpFlow.attemptsLeft}
        mustResend={otpFlow.mustResend}
        isExpired={otpFlow.isExpired}
        hasExpiry={otpFlow.hasExpiry}
        resendIn={otpFlow.resendIn}
        expiresIn={otpFlow.expiresIn}
        isSending={otpFlow.isSending}
        isVerifying={otpFlow.isVerifying}
        round={otpFlow.round}
        onVerify={otpFlow.verify}
        onResend={otpFlow.resend}
        onEditNumber={handleEditNumberFromOtp}
        onClose={otpFlow.close}
      />
    </div>
  );
};

export default Page;
