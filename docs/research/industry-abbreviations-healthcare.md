# Healthcare & Medical Industry - Database Column Abbreviations

## Research Sources
- CMS Medicare Fee-for-Service Claims Codebook (CCW/ResDAC)
- CMS CCLF Data Elements Resource
- OMOP Common Data Model (OHDSI)
- Epic Clarity / Caboodle table naming conventions
- i2b2 Clinical Data Model
- HL7 FHIR Resource naming
- Oracle Healthcare Data Repository
- HIPAA X12 837/835 EDI transaction standards
- SPARCS (Statewide Planning and Research Cooperative System)
- Stanford STARR Clinical Data Warehouse

---

## People

```
patient = PAT, PT, PTNT, PATNT
physician = PHYS, PHY, PHYSN
provider = PROV, PRV, PRVDR
nurse = NRS, NURS
practitioner = PRACT, PRACTNR, PRCTNR
caregiver = CG, CRGVR, CAREGVR
subscriber = SUBSCR, SUB, SUBS, SBSCR
dependent = DEP, DPND, DPNDT
beneficiary = BENE, BEN, BNFCRY
guarantor = GUAR, GRT, GUARNTR
person = PER, PERS, PRSN
member = MBR, MEM, MEMBR
insured = INSRD, INS
attending = ATTND, ATNDN, ATTNDG
referring = REF, RFRG, RFRNG
rendering = REND, RNDRG, RNDRNG
ordering = ORD, ORDRG
```

## Clinical

```
diagnosis = DIAG, DX, DG, DGNS
prescription = RX, PRESC, PRSCRPTN, SCRIP
procedure = PROC, PX, PRCDR
encounter = ENC, ENCTR, ENCNTR
admission = ADM, ADMIT, ADMTG, ADMSN
discharge = DISCH, DC, DSCHRG, DCHG
observation = OBS, OBSRV, OBSVTN
condition = COND, CND, CONDTN
allergy = ALG, ALGY, ALRGY
medication = MED, MEDCTN, MEDTN
immunization = IMM, IMMZ, IMMNZTN
vitals = VTL, VITL, VS
laboratory = LAB, LB
specimen = SPEC, SPCMN, SPECMN
radiology = RAD, RADLGY
result = RSLT, RES
treatment = TX, TRT, TRTMNT, TREAT
symptom = SX, SYMP, SYMPTM
assessment = ASMT, ASMNT, ASSESS
dosage = DOS, DOSE, DOSG
frequency = FREQ, FRQ
clinical = CLIN, CLN, CLNCL
history = HX, HIS, HIST
problem = PROB, PRBLM
episode = EPSD, EPI, EPISD
acuity = ACU, ACUTY
```

## Facility

```
hospital = HOSP, HSP, HSPTL
clinic = CLNC, CLN, CLIN
facility = FAC, FACL, FCLTY
department = DEPT, DPT
ward = WRD, WD
bed = BD, BED
room = RM, ROOM
location = LOC, LOCN, LOCTN
building = BLDG, BLD
floor = FLR, FL
unit = UNT, UN
campus = CAMP, CMPUS
site = STE, SITE
station = STN, STATN
organization = ORG, ORGN, ORGNZ
```

## Insurance & Billing

```
claim = CLM, CL
copay = COPAY, COP, CPAY
deductible = DED, DDCTBL, DEDUCT
premium = PREM, PRM, PREMM
coverage = COV, COVRG, CVRG
authorization = AUTH, AUTHZ, AUTHRZ
referral = REF, RFRL, RFRRL
eligibility = ELIG, ELGBLTY, ELGB
benefit = BEN, BNFT, BENFT
coinsurance = COINS, COINSRNC
reimbursement = REIMB, RMBRSMT
remittance = REMIT, RMTNC
payment = PAY, PMT, PYMT
charge = CHG, CHRG
adjustment = ADJ, ADJST, ADJMT
denial = DEN, DENL, DNL
appeal = APL, APPL, APPEL
policy = POL, PLCY
plan = PLN, PLAN
group = GRP, GRP_NUM
payer = PAY, PAYR, PYR
billing = BIL, BILL, BLLG
invoice = INV, INVC
service = SVC, SRVC, SERV
revenue = REV, REVNU
account = ACCT, ACT
transaction = TXN, TRANS, TRXN
```

## Coding Systems

```
icd = ICD
cpt = CPT
snomed = SNOMEDCT, SNMD, SNOMED
ndc = NDC
loinc = LOINC, LNC
hcpcs = HCPCS
drg = DRG
rxnorm = RXNORM, RXNRM
cvx = CVX
```

## Administrative

```
appointment = APPT, APT, APTMT
schedule = SCHED, SCHD, SCHDL
registration = REG, REGN, REGSTR
consent = CNSNT, CNS, CONSNT
directive = DIR, DRCTV, DIRCV
transfer = XFER, TRNSFR, TRSFR
order = ORD, ORDR
census = CENS, CNSS
disposition = DISP, DSPTN, DISPN
status = STS, STAT, STTS
priority = PRI, PRTY, PRIORT
category = CAT, CATG, CTGRY
type = TYP, TP
class = CLS, CLSS
code = CD, CDE
identifier = ID, IDENT, IDNTFR
number = NUM, NBR, NO
name = NM, NAM
date = DT, DAT
time = TM, TME
datetime = DTTM, DTM
description = DESC, DSCR, DSCRPTN
amount = AMT, AMNT
quantity = QTY, QUAN
sequence = SEQ, SEQN
version = VER, VRSN, VRS
```

## Record / Document Types

```
medical_record = MR, MEDREC, MRN
chart = CHRT, CHT
note = NTE, NOT
report = RPT, REPT, RPRT
document = DOC, DOCMT
summary = SUMM, SMRY
form = FRM, FORM
```

---

## Compound Patterns Observed in Real Systems

These are real compound column names found in CMS Medicare, Epic Clarity, and OMOP systems:

| Real Column Name | Decomposition |
|---|---|
| CLM_FROM_DT | claim + from + date |
| CLM_THRU_DT | claim + through + date |
| BENE_ID | beneficiary + identifier |
| PRVDR_NUM | provider + number |
| DGNS_CD | diagnosis + code |
| PRCDR_CD | procedure + code |
| PTNT_DSCHRG_STUS_CD | patient + discharge + status + code |
| ADMTG_DGNS_VRSN_CD | admitting + diagnosis + version + code |
| CLM_HHA_RFRL_CD | claim + home_health_agency + referral + code |
| PAT_ENC_DX | patient + encounter + diagnosis |
| HSP_ACCT_DX_LIST | hospital + account + diagnosis + list |
| HSP_ADMIT_DIAG | hospital + admit + diagnosis |
| CLM_TYPE_CD | claim + type + code |
| CHRG_ANCIL_AMT | charge + ancillary + amount |
| PAT_MRITL_STS | patient + marital + status |
| ICD_DGNS_VRSN_CD | ICD + diagnosis + version + code |
| SRVC_FROM_DT | service + from + date |

---

## Notes

1. **CMS Medicare** is the richest source of standardized healthcare column abbreviations. Their codebooks (CCW, MedPAR, DE-SynPUF) use a consistent abbreviation system across hundreds of fields.
2. **Epic Clarity** uses prefixes like PAT_, HSP_, HNO_, ORD_, MED_, RX_ to organize its 18,000+ tables by domain.
3. **OMOP CDM** uses full words in column names (e.g., `person_id`, `visit_occurrence`, `condition_concept_id`) and is less abbreviated.
4. **HL7 FHIR** uses full CamelCase resource names (Patient, Practitioner, Encounter) with no abbreviations in the standard itself.
5. **i2b2** uses mixed conventions: full names for tables (OBSERVATION_FACT, PATIENT_DIMENSION) but abbreviated suffixes (_cd, _num, _dt).
6. Healthcare abbreviations overlap significantly with general database abbreviations (DT, CD, NUM, AMT, STS, DESC, TYP) but add domain-specific terms (DX, RX, DGNS, PRCDR, BENE, PRVDR, DSCHRG).
