import { ucPost } from "./src/api.js";
import { randomUUID } from "crypto";

const LAT = 12.96535990012173;
const LNG = 77.64026933897144;
const CITY = "city_bangalore_v2";
const CATEGORY = "insta_maids";
const ADDRESS_ID = "65f685434938760026ac1aa6";
const PLACE_ID = "ChIJ57Ni7BwUrjsRA2Lchct3nYk";
const USER_ID = "59252dedd8bcf00c55a36891";
const UPI_VPA = process.env.UC_UPI_VPA || "7378666101@ptaxis";

async function run() {
  const t0 = Date.now();
  const log = (msg: string) => console.error(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);

  // Fresh session to get new draftOrderId
  const freshSessionId = randomUUID();
  process.env.UC_SESSION_ID = freshSessionId;
  log(`Fresh session: ${freshSessionId}`);

  // 1. Initiate
  log("1. Initiating journey...");
  const init = await ucPost("growth/customerJourney/initiateJourney", {
    city_key: null, userId: USER_ID, cityKey: CITY, countryKey: "IND",
    dataPoints: { coordinates: { lat: LAT, lng: LNG }, homescreenAddress: { addressId: ADDRESS_ID }, placeId: PLACE_ID },
    dimensions: { cityKey: CITY, coordinates: { lat: LAT, lng: LNG }, location: { lat: LAT, long: LNG }, categoryKey: CATEGORY },
    triggerSource: { details: {}, type: "category" }, userSegment: "repeat", userGender: null,
    firstFoldAnimations: [], addressBackground: { bgColor: "purple-60", secondaryBgColor: "white" },
    primaryFilterVisibility: true, numberOfFirstFoldImages_homescreen: 9, deeplinkParams: {}, screenUrl: null, isListing: false,
    utmContext: { utmCampaign: null, utmContent: null, utmMedium: "organic", utmSource: "google.com", utmTerm: null, userLanding: "homepage", userNew: 0 },
  }) as any;
  if (init.isError) { log(`FAILED: ${init.err_message}`); return; }
  const fjId = init.success.data.journeyConfig.sessionData.draftOrderId;
  const groupId = init.success.data.journeyConfig.sessionData.groupId;
  log(`fjId=${fjId}, groupId=${groupId}`);

  // 2. Add to cart
  log("2. Adding 1-hr Insta Help...");
  const cart = await ucPost("growth/customerJourney/updateJourney", {
    city_key: null, currentGroupId: groupId, fjId,
    updates: {
      type: "package", data: {
        packages: [{
          id: 64420, quantity: 1,
          variantOptions: [{
            optionKey: "664be40c9a6e17cd1b14876045dee787", lineItemName: "1 hour",
            variants: [{ variantId: 40615, quantity: 1 }], quantity: 1
          }],
          variants: [{ id: 40615, quantity: 1, duration: 60 }],
          categoryKey: CATEGORY, purpose: "instant",
        }], replaceExistingPackages: true,
      }
    },
  }) as any;
  if (cart.isError) { log(`FAILED: ${cart.err_message}`); return; }
  log("Cart updated");

  // 3. Get checkout
  log("3. Getting checkout...");
  const next = await ucPost("growth/customerJourney/getNextGroup", {
    draftOrderId: fjId, currentGroupId: groupId, cityKey: CITY,
  }) as any;
  if (next.isError) { log(`FAILED: ${next.err_message}`); return; }
  const checkoutGroupId = next.success.data.data.id;
  log(`checkoutGroupId=${checkoutGroupId}`);

  // 4. Load checkout
  log("4. Loading checkout...");
  const load = await ucPost("growth/customerJourney/loadGroup", {
    draftOrderId: fjId, currentGroupId: checkoutGroupId, cityKey: CITY, navigationStack: [groupId],
  }) as any;
  if (load.isError) { log(`FAILED: ${load.err_message}`); return; }
  const slotPrefetch = load.success?.data?.dataStore?.slotScreenPrefetch?.loaderAction?.data;
  const lineItem = slotPrefetch?.lineItems?.created?.lineItems?.[0];
  const hubId = lineItem?.dimensions?.spatial?.hub?.id ?? "6913529376f3e40026038954";
  log(`hubId=${hubId}`);

  // 5. Select slot - 45 mins from now (Instant usually implies < 60-90 mins)
  const now = new Date();
  const slotStart = new Date(now.getTime() + 45 * 60 * 1000);
  slotStart.setMinutes(Math.ceil(slotStart.getMinutes() / 15) * 15, 0, 0);
  const startTime = slotStart.toISOString();
  const endTime = new Date(slotStart.getTime() + 45 * 60 * 1000).toISOString();

  log(`5. Selecting slot: ${startTime}`);
  const slot = await ucPost("growth/customerJourney/updateSlot", {
    city_key: null, draftOrderId: fjId, groupId: checkoutGroupId,
    categoryWiseBookingDetails: [{
      slotDetails: {
        bookingStartTime: startTime, bookingEndTime: endTime,
        bookingTimeStrategy: "instant_flexible",
        flexibleSlotDetails: { startTime, endTime },
        hubId,
        preferredProvider: { id: "uc_assist", name: "Urban Company Auto-Assign" },
        filterStrategy: "instant",
      },
      categoryKey: CATEGORY,
    }],
  }) as any;
  if (slot.isError) { log(`FAILED: ${slot.err_message}`); return; }
  if (slot.success?.data?.isJourneyError) {
    log(`SLOT ERROR: ${slot.success.data.journeyErrorType}`);
    return;
  }

  // Extract amount
  const ds = slot.success?.data?.dataStore ?? {};
  let amount = 111;
  for (const [, v] of Object.entries(ds)) {
    const val = v as any;
    if (val?.checkoutOrderFlowData?.payment?.amount) {
      amount = val.checkoutOrderFlowData.payment.amount;
      break;
    }
  }
  log(`Slot accepted, amount=₹${amount}`);

  // 6. Get Payment Options (to find saved VPA or validate)
  log("6. Fetching payment options...");
  // We need to construct a minimal checkoutOrderFlowData or just rely on defaults
  // The tool uc_get_payment_options can take just the mandatory args
  const paymentOptions = await ucPost("monet/customers/getPaymentOptionsScreen", {
    city_key: null,
    customer: { id: "", eligibilityDetails: {} },
    location: { city: CITY },
    payment: {
      flow: "CUSTOMER_SELLING_JOURNEY",
      flowId: fjId,
      amount: amount,
    },
    emiDetails: { isApplicable: false },
    areUCCreditsApplied: false,
    categoryKey: CATEGORY,
    categoryKeys: [CATEGORY],
    thirdPartyDetails: {},
    journeyDetails: { id: fjId, type: "REGULAR" },
    couponDetails: { appliedCouponDetails: {} },
    payLaterDetails: {
      isDisabled: false,
      isHidden: true,
      disableReasons: [],
      allowedPaymentMediumsForPayLater: [],
    },
    amountToRedeemUcCreditsOn: amount,
    skipCache: false,
    sourceFlow: "preRequest",
    ucCreditsToBeApplied: 0,
  }) as any;

  let vpaToUse = process.env.UC_UPI_VPA;
  let useSavedInstrument = false;

  if (paymentOptions.success?.data?.data?.savedPaymentInstruments) {
    const saved = paymentOptions.success.data.data.savedPaymentInstruments;
    const savedUpi = saved.find((i: any) => i.paymentMethodType === "UPI_COLLECT");
    if (savedUpi) {
      log(`Found saved VPA: ${savedUpi.paymentMethod}`);
      if (!vpaToUse) {
        vpaToUse = savedUpi.paymentMethod;
        useSavedInstrument = true;
        log(`Using saved VPA: ${vpaToUse}`);
      }
    }
  }

  // DEBUG: Inspect availble payment gateways
  const options = paymentOptions.success?.data?.data?.paymentOptions || [];
  log("Available Payment Options:");
  options.forEach((opt: any) => {
    const gId = opt.gatewayId;
    const type = opt.paymentMethodType;
    log(` - Type: ${type}, GatewayID: ${gId}`);
  });

  if (!vpaToUse) {
    log("ERROR: No UC_UPI_VPA set and no saved VPA found.");
    log("Please set UC_UPI_VPA in your .env file.");
    return;
  }

  // Find correct gateway ID for UPI_COLLECT
  const upiOption = options.find((o: any) => o.paymentMethodType === "UPI_COLLECT");
  const gatewayId = upiOption?.gatewayId || 22; // Default to 22 only if not found
  log(`Using Gateway ID: ${gatewayId}`);

  // 7. PAY with VPA - Detailed Payload
  log(`7. Sending UPI collect to ${vpaToUse} for ₹${amount} via gateway ${gatewayId}...`);

  // Use uc_initiate_checkout_order but with exact payload structure seen in successful web traces if needed
  // For now, let's try injecting the 'isSavedInstrument': false explicitly and ensure gatewayId is 22

  const initiatePaymentPayload = {
    isSystemInitiated: false,
    isPayLaterSelected: false,
    sourceBreakup: [{ mode: "ONLINE", amount }],
    onlinePaymentInfo: {
      gatewayId: gatewayId, // Dynamic Gateway ID
      paymentMethodType: "UPI_COLLECT",
      paymentMethod: vpaToUse,
      saveInstrument: true,
      isSavedInstrument: useSavedInstrument, // Force new instrument flow only if not using saved
      // innovative/optional fields often sent by web client
      additionalParams: {
        "display_name": "Urban Company",
        "remarks": "Service Booking"
      }
    },
  };

  log("Payment Payload:", JSON.stringify(initiatePaymentPayload, null, 2));

  const pay = await ucPost("growth/customerJourney/initiateCheckoutOrder", {
    city_key: null,
    journeyDetails: { id: fjId, type: "REGULAR" },
    initiatePaymentPayload: initiatePaymentPayload,
  }) as any;

  if (pay.isError) { log(`PAY ERROR: ${pay.err_message}`); return; }
  if (pay.success?.data?.isJourneyError) {
    log(`PAY JOURNEY ERROR: ${pay.success.data.journeyErrorType}`);
    return;
  }

  // Check specifically for Juspay response
  const paymentDetails = pay.success?.data?.paymentDetails;
  if (paymentDetails?.status === "IN_PROGRESS" && paymentDetails?.vendorTransactionInfo?.processPaymentViaSDKParams?.vendorCode === "JUSPAY") {
    log(">> JUSPAY SAYS: IN_PROGRESS. API accepted request.");
    log(`>> Juspay Txn ID: ${paymentDetails.vendorTransactionInfo.processPaymentViaSDKParams.vendorTransactionId}`);
    log(">> Please check phone for notification from your UPI app (GPay/PhonePe/Paytm).");
  } else {
    log(">> WARNING: Payment status is " + paymentDetails?.status);
  }

  const d = pay.success?.data;
  log("========================================");
  log("✅ UPI COLLECT REQUESTED");
  log("========================================");
  log(`  Order ID: ${d?.checkoutOrderId}`);
  log(`  Txn ID: ${d?.checkoutTransactionId}`);
  log(`  Amount: ₹${amount}`);
  log(`  VPA: ${vpaToUse}`);

  const fs = await import("fs");
  fs.writeFileSync("/tmp/uc-order-result.json", JSON.stringify(pay, null, 2));
}

run().catch(e => console.error("FATAL:", e));
