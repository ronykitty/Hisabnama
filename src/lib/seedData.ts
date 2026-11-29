import type { AccountType } from '../types/accounting.ts';

export interface SeedCategoryDef {
  id: string;
  kind: 'expense' | 'income';
  name: string;
  nameBn: string;
  subcategories?: { id: string; name: string; nameBn: string }[];
}

export const DEFAULT_EXPENSE_CATEGORIES: SeedCategoryDef[] = [
  {
    id: 'cat_exp_house_rent',
    kind: 'expense',
    name: 'House Rent and Service Charge',
    nameBn: 'বাসা ভাড়া ও সার্ভিস চার্জ',
    subcategories: [
      { id: 'sub_rent', name: 'House Rent', nameBn: 'বাসা ভাড়া' },
      { id: 'sub_service_charge', name: 'Service Charge & Utilities', nameBn: 'সার্ভিস চার্জ ও ইউটিলিটি' },
    ],
  },
  {
    id: 'cat_exp_wlc',
    kind: 'expense',
    name: 'World Literature Centre',
    nameBn: 'বিশ্বসাহিত্য কেন্দ্র',
    subcategories: [
      { id: 'sub_wlc_transport', name: 'WLC Transportation', nameBn: 'যাতায়াত' },
      { id: 'sub_wlc_tea', name: 'WLC Tea & Snacks', nameBn: 'চা ও নাস্তা' },
      { id: 'sub_wlc_food', name: 'WLC Food', nameBn: 'খাবার' },
    ],
  },
  {
    id: 'cat_exp_entertainment',
    kind: 'expense',
    name: 'Entertainment',
    nameBn: 'বিনোদন',
  },
  {
    id: 'cat_exp_parks',
    kind: 'expense',
    name: 'Parks and Recreation',
    nameBn: 'পার্ক ও বিনোদন',
    subcategories: [
      { id: 'sub_park_ramna', name: 'Ramna Park', nameBn: 'রমনা পার্ক' },
      { id: 'sub_park_suhrawardy', name: 'Suhrawardy Udyan', nameBn: 'সোহরাওয়ার্দী উদ্যান' },
      { id: 'sub_park_chandrima', name: 'Chandrima Udyan', nameBn: 'চন্দ্রিমা উদ্যান' },
      { id: 'sub_park_diabari', name: 'Uttara Diabari', nameBn: 'উত্তরা দিয়াবাড়ি' },
      { id: 'sub_park_botanical', name: 'Botanical Garden', nameBn: 'বোটানিক্যাল গার্ডেন' },
    ],
  },
  {
    id: 'cat_exp_books',
    kind: 'expense',
    name: 'Books, Literature and Reading',
    nameBn: 'বই, সাহিত্য ও পড়াশোনা',
  },
  {
    id: 'cat_exp_river',
    kind: 'expense',
    name: 'River Exploration and Boat Trips',
    nameBn: 'নদী ভ্রমণ ও নৌকা ভ্রমণ',
  },
  {
    id: 'cat_exp_domestic_travel',
    kind: 'expense',
    name: 'Domestic Travel and District Exploration',
    nameBn: 'দেশের ভেতর ভ্রমণ ও জেলা অন্বেষণ',
  },
  {
    id: 'cat_exp_transport',
    kind: 'expense',
    name: 'Transport',
    nameBn: 'যাতায়াত ও পরিবহন',
    subcategories: [
      { id: 'sub_tr_train', name: 'Train', nameBn: 'ট্রেন' },
      { id: 'sub_tr_bus', name: 'Bus', nameBn: 'বাস' },
      { id: 'sub_tr_launch', name: 'Launch', nameBn: 'লঞ্চ' },
      { id: 'sub_tr_air', name: 'Airplane', nameBn: 'বিমান' },
      { id: 'sub_tr_local', name: 'Local Transport', nameBn: 'লোকাল পরিবহন' },
    ],
  },
  {
    id: 'cat_exp_heritage',
    kind: 'expense',
    name: 'Heritage Exploration',
    nameBn: 'ঐতিহ্য ও প্রত্নতত্ত্ব ভ্রমণ',
  },
  {
    id: 'cat_exp_intl_travel',
    kind: 'expense',
    name: 'International Travel',
    nameBn: 'আন্তর্জাতিক ভ্রমণ',
    subcategories: [
      { id: 'sub_intl_india', name: 'India', nameBn: 'ভারত' },
      { id: 'sub_intl_nepal', name: 'Nepal', nameBn: 'নেপাল' },
      { id: 'sub_intl_china', name: 'China', nameBn: 'চীন' },
      { id: 'sub_intl_other', name: 'Other Countries', nameBn: 'অন্যান্য দেশ' },
    ],
  },
  {
    id: 'cat_exp_restaurants',
    kind: 'expense',
    name: 'Restaurants, Food and Treats',
    nameBn: 'রেস্তোরাঁ, খাবার ও ট্রিট',
  },
  {
    id: 'cat_exp_family',
    kind: 'expense',
    name: 'Family Members',
    nameBn: 'পরিবারের সদস্যবৃন্দ',
    subcategories: [
      { id: 'sub_fam_brother', name: 'Brother', nameBn: 'ভাই' },
      { id: 'sub_fam_sister', name: 'Sister', nameBn: 'বোন' },
      { id: 'sub_fam_bhabhi', name: 'Sister-in-law', nameBn: 'ভাবি' },
      { id: 'sub_fam_nephews', name: 'Nephews & Nieces', nameBn: 'ভাতিজা ও ভাতিজি' },
      { id: 'sub_fam_cousins', name: 'Cousins & Relatives', nameBn: 'চাচাতো/মামাতো ভাইবোন ও আত্মীয়' },
    ],
  },
  {
    id: 'cat_exp_relationship',
    kind: 'expense',
    name: 'Relationship Travel and Visits',
    nameBn: 'সম্পর্কভিত্তিক যাতায়াত ও সাক্ষাৎ',
  },
  {
    id: 'cat_exp_clothing',
    kind: 'expense',
    name: 'Clothing, Shoes and Accessories',
    nameBn: 'পোশাক, জুতা ও আনুষঙ্গিক',
  },
  {
    id: 'cat_exp_gadgets',
    kind: 'expense',
    name: 'Mobile, Computer, Camera and Gadgets',
    nameBn: 'মোবাইল, কম্পিউটার, ক্যামেরা ও গ্যাজেট',
  },
  {
    id: 'cat_exp_repair',
    kind: 'expense',
    name: 'Device Repair and Maintenance',
    nameBn: 'ডিভাইস মেরামত ও রক্ষণাবেক্ষণ',
  },
  {
    id: 'cat_exp_charity',
    kind: 'expense',
    name: 'Donations, Sadaqah and Medical Assistance',
    nameBn: 'দান, সদকা ও চিকিৎসা সহায়তা',
  },
  {
    id: 'cat_exp_education',
    kind: 'expense',
    name: 'Higher Education, Applications and Exams',
    nameBn: 'উচ্চশিক্ষা, আবেদন ও পরীক্ষা',
  },
  {
    id: 'cat_exp_medical',
    kind: 'expense',
    name: 'Medical and Healthcare',
    nameBn: 'মেডিক্যাল সংক্রান্ত খরচ',
    subcategories: [
      { id: 'sub_med_doctor', name: 'Doctor Visit & Consultation', nameBn: 'ডাক্তার ভিজিট ও পরামর্শ' },
      { id: 'sub_med_medicine', name: 'Medicine & Pharmacy', nameBn: 'ওষুধ ও ফার্মেসি' },
      { id: 'sub_med_test', name: 'Diagnostics & Lab Tests', nameBn: 'প্যাথলজি ও মেডিকেল টেস্ট' },
      { id: 'sub_med_hospital', name: 'Hospital & Emergency Care', nameBn: 'হাসপাতাল ও জরুরি চিকিৎসা' },
    ],
  },
  {
    id: 'cat_exp_online_misc',
    kind: 'expense',
    name: 'Online Purchases and Miscellaneous',
    nameBn: 'অনলাইন কেনাকাটা ও বিবিধ খরচ',
  },
];

export const DEFAULT_INCOME_CATEGORIES: SeedCategoryDef[] = [
  { id: 'cat_inc_online', kind: 'income', name: 'Online Income', nameBn: 'অনলাইন আয়' },
  { id: 'cat_inc_freelancing', kind: 'income', name: 'Freelancing', nameBn: 'ফ্রিল্যান্সিং' },
  { id: 'cat_inc_business', kind: 'income', name: 'Business Income', nameBn: 'ব্যবসায়িক আয়' },
  { id: 'cat_inc_salary', kind: 'income', name: 'Salary', nameBn: 'বেতন' },
  { id: 'cat_inc_parttime', kind: 'income', name: 'Part-time Income', nameBn: 'পার্ট-টাইম আয়' },
  { id: 'cat_inc_direct_surplus', kind: 'income', name: 'Direct Fund Surplus', nameBn: 'ডিরেক্ট ফান্ড উদ্বৃত্ত' },
  { id: 'cat_inc_gifts', kind: 'income', name: 'Gifts', nameBn: 'উপহার' },
  { id: 'cat_inc_loan_repayment', kind: 'income', name: 'Loan Repayment Received', nameBn: 'ঋণ ফেরত প্রাপ্তি' },
  { id: 'cat_inc_other', kind: 'income', name: 'Other Income', nameBn: 'অন্যান্য আয়' },
];

export const DEFAULT_ACCOUNTS: {
  id: string;
  name: string;
  accountType: AccountType;
  bankName?: string;
}[] = [
  { id: 'acc_cash', name: 'হাতে নগদ (Cash)', accountType: 'cash' },
  { id: 'acc_bkash', name: 'বিকাশ (bKash)', accountType: 'bkash' },
  { id: 'acc_nagad', name: 'নগদ (Nagad)', accountType: 'nagad' },
  { id: 'acc_rocket', name: 'রকেট (Rocket)', accountType: 'rocket' },
  { id: 'acc_bank_main', name: 'ব্যাংক / বাংলা QR (Bank)', accountType: 'bank', bankName: 'City / Prime Bank' },
];

export const GROCERY_CATEGORIES = [
  'Fish and Meat',
  'Eggs',
  'Vegetables',
  'Rice and Grains',
  'Oil and Spices',
  'Dairy and Other Food',
  'Fruits',
  'Medical Expenses',
  'Monthly Bills',
  'Cleaning Supplies',
  'Personal Care',
  'Snacks and Beverages',
  'Other Household Items',
];

export const GROCERY_CATEGORY_BN: Record<string, string> = {
  'Fish and Meat': 'মাছ ও মাংস',
  Eggs: 'ডিম',
  Vegetables: 'শাকসবজি',
  'Rice and Grains': 'চাল ও শস্য',
  'Oil and Spices': 'তেল ও মসলা',
  'Dairy and Other Food': 'দুগ্ধজাত ও অন্যান্য খাবার',
  Fruits: 'ফল কেনার খরচ',
  'Medical Expenses': 'মেডিক্যাল সংক্রান্ত খরচ',
  'Monthly Bills': 'মাসিক বিলসমূহ',
  'Cleaning Supplies': 'পরিষ্কার-পরিচ্ছন্নতা সামগ্রী',
  'Personal Care': 'ব্যক্তিগত যত্ন',
  'Snacks and Beverages': 'নাশতা ও পানীয়',
  'Other Household Items': 'অন্যান্য গৃহস্থালি সামগ্রী',
};

export const MONTHLY_BILL_PRODUCT_IDS = [
  'prod_bill_gas',
  'prod_bill_electricity',
  'prod_bill_internet',
  'prod_bill_rahim',
  'prod_bill_maid',
  'prod_bill_milk',
] as const;

export const GROCERY_UNITS = [
  'Piece',
  'KG',
  'Gram',
  'Liter',
  'Pack',
  'Packet',
  'Bottle',
  'Dozen',
  'Bag',
  'Month',
];

export const DIRECT_FUND_CATEGORIES = [
  'ফাইয়াজ — ডায়াপার, ফল, ওষুধ ও ডাক্তার',
  'সামিহা — স্কুল ও অন্যান্য খরচ',
  'রহিম',
  'পরিবারের অন্যান্য সদস্য',
  'গৃহস্থালি বিবিধ',
  'জরুরি যাতায়াত',
  'ঈদ ভ্রমণ ও খরচ',
];

export const SPECIAL_EXPENSE_CATEGORIES = [
  'মেডিক্যাল ও চিকিৎসা সংক্রান্ত খরচ',
  'কুরবানি (Qurbani)',
  'বাবার বাংলাদেশ সফর',
  'ঈদ খরচ (Eid)',
  'হঠাৎ বাড়ি সফর',
  'বিশেষ পারিবারিক খরচ',
  'জরুরি খরচ',
];

export interface SeedGroceryProductDef {
  id: string;
  name: string;
  nameBn: string;
  parentCategory: string;
  defaultUnit: string;
  defaultUnitPricePaisa: number;
}

// Every product has its own independent Product ID (Requirements D & E)
export const DEFAULT_GROCERY_PRODUCTS: SeedGroceryProductDef[] = [
  // Eggs
  { id: 'prod_eggs', name: 'Eggs', nameBn: 'ডিম (ফার্ম)', parentCategory: 'Eggs', defaultUnit: 'Piece', defaultUnitPricePaisa: 1250 },
  { id: 'prod_duck_eggs', name: 'Duck Eggs', nameBn: 'হাঁসের ডিম', parentCategory: 'Eggs', defaultUnit: 'Piece', defaultUnitPricePaisa: 1800 },
  { id: 'prod_local_eggs', name: 'Local Chicken Eggs', nameBn: 'দেশি মুরগির ডিম', parentCategory: 'Eggs', defaultUnit: 'Piece', defaultUnitPricePaisa: 2000 },
  // Fish and Meat
  { id: 'prod_household_fish', name: 'Household Fish', nameBn: 'ঘরের মাছ', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 38000 },
  { id: 'prod_faiyaz_fish', name: "Faiyaz's Fish", nameBn: 'ফাইয়াজের মাছ', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 45000 },
  { id: 'prod_beef', name: 'Beef', nameBn: 'গরুর মাংস', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 75000 },
  { id: 'prod_mutton', name: 'Mutton', nameBn: 'খাসির মাংস', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 110000 },
  { id: 'prod_duck', name: 'Duck', nameBn: 'হাঁস', parentCategory: 'Fish and Meat', defaultUnit: 'Piece', defaultUnitPricePaisa: 65000 },
  { id: 'prod_broiler_chicken', name: 'Broiler Chicken', nameBn: 'ব্রয়লার মুরগি', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 20000 },
  { id: 'prod_cock_chicken', name: 'Cock Chicken', nameBn: 'কক মুরগি', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 31000 },
  { id: 'prod_layer_chicken', name: 'Layer Chicken', nameBn: 'লেয়ার মুরগি', parentCategory: 'Fish and Meat', defaultUnit: 'KG', defaultUnitPricePaisa: 28000 },
  // Oil and Spices (Strictly independent products)
  { id: 'prod_soybean_oil', name: 'Soybean Oil', nameBn: 'সয়াবিন তেল', parentCategory: 'Oil and Spices', defaultUnit: 'Liter', defaultUnitPricePaisa: 17500 },
  { id: 'prod_onion', name: 'Onions', nameBn: 'পেঁয়াজ', parentCategory: 'Oil and Spices', defaultUnit: 'KG', defaultUnitPricePaisa: 9500 },
  { id: 'prod_garlic', name: 'Garlic', nameBn: 'রসুন', parentCategory: 'Oil and Spices', defaultUnit: 'KG', defaultUnitPricePaisa: 22000 },
  { id: 'prod_ginger', name: 'Ginger', nameBn: 'আদা', parentCategory: 'Oil and Spices', defaultUnit: 'KG', defaultUnitPricePaisa: 24000 },
  { id: 'prod_dry_chili', name: 'Dry Chili', nameBn: 'শুকনা মরিচ', parentCategory: 'Oil and Spices', defaultUnit: 'Gram', defaultUnitPricePaisa: 45 },
  { id: 'prod_cardamom', name: 'Cardamom', nameBn: 'এলাচ', parentCategory: 'Oil and Spices', defaultUnit: 'Gram', defaultUnitPricePaisa: 420 },
  { id: 'prod_cinnamon', name: 'Cinnamon', nameBn: 'দারুচিনি', parentCategory: 'Oil and Spices', defaultUnit: 'Gram', defaultUnitPricePaisa: 90 },
  { id: 'prod_bay_leaves', name: 'Bay Leaves', nameBn: 'তেজপাতা', parentCategory: 'Oil and Spices', defaultUnit: 'Packet', defaultUnitPricePaisa: 3000 },
  { id: 'prod_cumin', name: 'Cumin', nameBn: 'জিরা', parentCategory: 'Oil and Spices', defaultUnit: 'Gram', defaultUnitPricePaisa: 130 },
  { id: 'prod_turmeric', name: 'Turmeric', nameBn: 'হলুদ গুঁড়া', parentCategory: 'Oil and Spices', defaultUnit: 'Gram', defaultUnitPricePaisa: 60 },
  { id: 'prod_salt', name: 'Salt', nameBn: 'লবণ', parentCategory: 'Oil and Spices', defaultUnit: 'KG', defaultUnitPricePaisa: 4200 },
  // Rice and Grains
  { id: 'prod_rice', name: 'Rice', nameBn: 'চাল', parentCategory: 'Rice and Grains', defaultUnit: 'KG', defaultUnitPricePaisa: 7500 },
  { id: 'prod_flattened_rice', name: 'Flattened Rice', nameBn: 'চিড়া', parentCategory: 'Rice and Grains', defaultUnit: 'KG', defaultUnitPricePaisa: 8500 },
  { id: 'prod_puffed_rice', name: 'Puffed Rice', nameBn: 'মুড়ি', parentCategory: 'Rice and Grains', defaultUnit: 'KG', defaultUnitPricePaisa: 9000 },
  { id: 'prod_flour', name: 'Flour', nameBn: 'আটা / ময়দা', parentCategory: 'Rice and Grains', defaultUnit: 'KG', defaultUnitPricePaisa: 6200 },
  // Vegetables
  { id: 'prod_potato', name: 'Potatoes', nameBn: 'আলু', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 5500 },
  { id: 'prod_eggplant', name: 'Eggplant', nameBn: 'বেগুন', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 7000 },
  { id: 'prod_beans', name: 'Beans', nameBn: 'শিম / বরবটি', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 8000 },
  { id: 'prod_cauliflower', name: 'Cauliflower', nameBn: 'ফুলকপি', parentCategory: 'Vegetables', defaultUnit: 'Piece', defaultUnitPricePaisa: 5000 },
  { id: 'prod_broccoli', name: 'Broccoli', nameBn: 'ব্রকলি', parentCategory: 'Vegetables', defaultUnit: 'Piece', defaultUnitPricePaisa: 7000 },
  { id: 'prod_snake_gourd', name: 'Snake Gourd', nameBn: 'চিচিঙ্গা', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 6000 },
  { id: 'prod_pointed_gourd', name: 'Pointed Gourd', nameBn: 'পটোল', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 6500 },
  { id: 'prod_bottle_gourd', name: 'Bottle Gourd', nameBn: 'লাউ', parentCategory: 'Vegetables', defaultUnit: 'Piece', defaultUnitPricePaisa: 6500 },
  { id: 'prod_tamarind', name: 'Tamarind', nameBn: 'তেঁতুল', parentCategory: 'Vegetables', defaultUnit: 'KG', defaultUnitPricePaisa: 18000 },
  // Dairy & Sweets
  { id: 'prod_sweets', name: 'Sweets', nameBn: 'মিষ্টি', parentCategory: 'Dairy and Other Food', defaultUnit: 'KG', defaultUnitPricePaisa: 40000 },
  // Snacks and Beverages
  { id: 'prod_tea', name: 'Tea', nameBn: 'চা পাতা', parentCategory: 'Snacks and Beverages', defaultUnit: 'Packet', defaultUnitPricePaisa: 19000 },
  { id: 'prod_coffee', name: 'Coffee', nameBn: 'কফি', parentCategory: 'Snacks and Beverages', defaultUnit: 'Bottle', defaultUnitPricePaisa: 45000 },
  { id: 'prod_noodles', name: 'Noodles', nameBn: 'নুডলস', parentCategory: 'Snacks and Beverages', defaultUnit: 'Pack', defaultUnitPricePaisa: 18000 },
  { id: 'prod_biscuits', name: 'Biscuits', nameBn: 'বিস্কুট', parentCategory: 'Snacks and Beverages', defaultUnit: 'Packet', defaultUnitPricePaisa: 6000 },
  // Cleaning Supplies & Personal Care
  { id: 'prod_soap', name: 'Soap', nameBn: 'সাবান', parentCategory: 'Personal Care', defaultUnit: 'Piece', defaultUnitPricePaisa: 5500 },
  { id: 'prod_detergent', name: 'Detergent', nameBn: 'ডিটারজেন্ট', parentCategory: 'Cleaning Supplies', defaultUnit: 'KG', defaultUnitPricePaisa: 16500 },
  { id: 'prod_vim', name: 'Vim Dishwash', nameBn: 'ভিম', parentCategory: 'Cleaning Supplies', defaultUnit: 'Bottle', defaultUnitPricePaisa: 13500 },
  { id: 'prod_hand_wash', name: 'Hand Wash', nameBn: 'হ্যান্ড ওয়াশ', parentCategory: 'Personal Care', defaultUnit: 'Bottle', defaultUnitPricePaisa: 15000 },
  { id: 'prod_tissue', name: 'Tissue', nameBn: 'টিস্যু পেপার', parentCategory: 'Other Household Items', defaultUnit: 'Pack', defaultUnitPricePaisa: 7500 },
  { id: 'prod_toothpaste', name: 'Toothpaste', nameBn: 'টুথপেস্ট', parentCategory: 'Personal Care', defaultUnit: 'Piece', defaultUnitPricePaisa: 12000 },
  { id: 'prod_body_wash', name: 'Body Wash', nameBn: 'বডি ওয়াশ', parentCategory: 'Personal Care', defaultUnit: 'Bottle', defaultUnitPricePaisa: 32000 },
  { id: 'prod_laundry_soap', name: 'Laundry Soap', nameBn: 'কাপড় কাচার সাবান', parentCategory: 'Cleaning Supplies', defaultUnit: 'Piece', defaultUnitPricePaisa: 4000 },
  // Fruits (ফল কেনার খরচ)
  { id: 'prod_fruit_banana', name: 'Banana', nameBn: 'কলা', parentCategory: 'Fruits', defaultUnit: 'Dozen', defaultUnitPricePaisa: 14000 },
  { id: 'prod_fruit_apple', name: 'Apple', nameBn: 'আপেল', parentCategory: 'Fruits', defaultUnit: 'KG', defaultUnitPricePaisa: 32000 },
  { id: 'prod_fruit_orange', name: 'Malta / Orange', nameBn: 'মাল্টা / কমলা', parentCategory: 'Fruits', defaultUnit: 'KG', defaultUnitPricePaisa: 28000 },
  { id: 'prod_fruit_seasonal', name: 'Seasonal Fruits', nameBn: 'মৌসুমি ফল / ফল কেনার খরচ', parentCategory: 'Fruits', defaultUnit: 'KG', defaultUnitPricePaisa: 0 },
  // Medical Expenses (মেডিক্যাল সংক্রান্ত খরচ)
  { id: 'prod_med_medicine', name: 'Medicine & Pharmacy', nameBn: 'ওষুধ ও ফার্মেসি', parentCategory: 'Medical Expenses', defaultUnit: 'Pack', defaultUnitPricePaisa: 0 },
  { id: 'prod_med_supplies', name: 'Medical & First Aid Supplies', nameBn: 'মেডিক্যাল ও প্রাথমিক চিকিৎসা সামগ্রী', parentCategory: 'Medical Expenses', defaultUnit: 'Pack', defaultUnitPricePaisa: 0 },
  // Monthly Bills (মাসিক বিলসমূহ — আলাদা গ্রুপ)
  { id: 'prod_bill_gas', name: 'Gas Bill', nameBn: 'গ্যাস বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 108000 },
  { id: 'prod_bill_electricity', name: 'Electricity Bill', nameBn: 'বিদ্যুৎ বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 0 },
  { id: 'prod_bill_internet', name: 'Internet Bill', nameBn: 'ইন্টারনেট বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 100000 },
  { id: 'prod_bill_rahim', name: "Rahim's Bill", nameBn: 'রাহিমের বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 0 },
  { id: 'prod_bill_maid', name: 'Househelp / Maid Bill', nameBn: 'কাজের মহিলার বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 0 },
  { id: 'prod_bill_milk', name: 'Milk Bill', nameBn: 'দুধ বিল', parentCategory: 'Monthly Bills', defaultUnit: 'Month', defaultUnitPricePaisa: 0 },
];
