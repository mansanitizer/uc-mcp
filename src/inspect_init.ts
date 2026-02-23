
import { ucPost } from "./api.js";
import { randomUUID } from "crypto";
import * as dotenv from 'dotenv';
import * as fs from 'fs';

dotenv.config();

const DEFAULTS = {
    lat: 12.96535990012173,
    lng: 77.64026933897144,
    cityKey: "city_bangalore_v2",
    categoryKey: "insta_maids",
    addressId: "65f685434938760026ac1aa6",
    placeId: "ChIJ57Ni7BwUrjsRA2Lchct3nYk",
    userId: "59252dedd8bcf00c55a36891"
};

async function main() {
    process.env.UC_SESSION_ID = randomUUID();

    console.log("Initiating Journey...");

    const initPayload = {
        city_key: null,
        userId: DEFAULTS.userId,
        cityKey: DEFAULTS.cityKey,
        countryKey: "IND",
        dataPoints: {
            coordinates: { lat: DEFAULTS.lat, lng: DEFAULTS.lng },
            homescreenAddress: { addressId: DEFAULTS.addressId },
            placeId: DEFAULTS.placeId
        },
        dimensions: {
            cityKey: DEFAULTS.cityKey,
            coordinates: { lat: DEFAULTS.lat, lng: DEFAULTS.lng },
            location: { lat: DEFAULTS.lat, long: DEFAULTS.lng },
            categoryKey: DEFAULTS.categoryKey
        },
        triggerSource: { details: {}, type: "category" },
        userSegment: "repeat",
        firstFoldAnimations: [],
        addressBackground: { bgColor: "purple-60", secondaryBgColor: "white" },
        primaryFilterVisibility: true,
        numberOfFirstFoldImages_homescreen: 9,
        deeplinkParams: {},
        isListing: false,
        utmContext: { utmMedium: "organic", utmSource: "google.com", userLanding: "homepage", userNew: 0 },
    };

    const init = await ucPost("growth/customerJourney/initiateJourney", initPayload) as any;

    if (init.isError) {
        console.error("Error:", init.err_message);
        return;
    }

    console.log("Success! Dumping keys...");

    const data = init.success?.data;
    if (!data) {
        console.error("No data found");
        return;
    }

    // Dump the full response to a file for analysis
    fs.writeFileSync("init_response.json", JSON.stringify(data, null, 2));
    console.log("Response saved to init_response.json");
}

main().catch(console.error);
