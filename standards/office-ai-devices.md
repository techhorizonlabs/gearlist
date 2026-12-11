# Office AI device standard

**Status:** Draft 0.1, 11 December 2026. Not a certification, and not approval for any purchase.  
**Licence:** text and checklists under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Copy and adapt it with attribution to Gearlist.  
**Scope:** A copyable method for comparing endpoint devices and shared inference options for workplace transcription and summarisation. It is not legal, privacy, cybersecurity, financial-services or procurement advice.

## 1. Purpose and principles

Use it to answer four separate questions about any device:

1. What does this device do well for the intended workload?
2. What data and operational controls are required to use it safely?
3. What is the three-year cost and support burden?
4. What has actually been tested, and what is only inferred from specifications?

The standard is vendor-neutral and repeatable. It does not imply that local processing is automatically safer, that a listed product is compliant, or that a score is a certification. The customer’s accountable owner decides whether a tool and workflow are permitted.

## 2. Copyable capability ladder

Use the same ladder across sectors; set the minimum control profile separately for each deployment.

| Level | Example capability | Good fit | Limits to state |
|---|---|---|---|
| **A. Cloud-assisted basic endpoint** | Managed 16 GB / 512 GB business laptop; approved cloud transcription/summarisation | Standard office work; the device records or uploads only when an approved service and workflow permit it | Local storage and a capable browser do not mean local AI. Cloud data handling depends on the service contract, settings and workflow. |
| **B. Local transcription endpoint** | Recent business laptop, preferably 32 GB / 1 TB; CPU or integrated GPU acceleration | Batch transcription of one meeting at a time using a speech-recognition model; drafts with timestamps | Speed and battery impact vary. A laptop is not a shared multi-user server. Transcription does not itself produce a reliable summary. |
| **C. Upgradeable or power-user endpoint** | Business laptop with verified replaceable RAM/SSD; 32 GB / 1 TB baseline, higher capacity if the workload demonstrates need | Frequent local transcription, development or testing small local language models | Upgradeability is SKU-specific. More system RAM does not equal GPU VRAM or guarantee fast summarisation. |
| **D. Shared inference appliance** | High-unified-memory Apple host or supported NVIDIA GPU workstation/server behind a controlled service | Queued processing, shared transcription and small/medium-model summarisation where volume and concurrency justify it | Requires identity, authorization, network isolation, patching, monitoring, backups, support ownership and tested capacity. It is not compliant by virtue of being on-premises. |

Always report speech recognition and language-model summarisation separately. Recordings can be transcribed locally on modest devices while summarisation remains cloud-assisted or is sent to a controlled shared host. State model, quantisation, language, audio duration, turnaround time and concurrency in results.

## 3. Sector extensions: common core, different gates

The **core** records hardware, workload, evidence, cost and support. A **sector pack** adds the customer’s regulatory and operational questions; it must not silently change the core score or claim legal approval.

### Higher-regulation / sensitive-data profile

Examples may include financial advice, accounting, legal, health, insurance and public-sector work. The exact obligations differ by entity, activity, jurisdiction, contract and data class. Require the buyer’s own accountable privacy/compliance/security owners to complete this pack.

- Data classes allowed for recording, transcription, summarisation and model prompts.
- Recording notice/consent process and permitted meeting types.
- Processing location, subprocessors, access and retention/deletion terms.
- Identity, MFA, device management, encryption, patching, endpoint protection and auditability.
- Matter/client-level authorization; no cross-client retrieval by default.
- Approved record system, human review, correction trail and retention decision.
- Supplier support location, escalation path, warranty, repair/loaner, incident notification and end-of-life.
- Applicable framework mapping, such as ACSC Essential Eight maturity guidance; mapping is not evidence of compliance.
- Sector-specific review: e.g. ASIC advice-record obligations where applicable; do not assume every transcript or summary is itself a record of advice.

### Lower-regulation / general SME profile

Examples may include trades, retail, agencies and creators. “Less regulated” does not mean “no privacy, security or contract duties.” Keep a proportionate baseline:

- Identify personal, confidential and commercially sensitive data.
- Check service terms, model-training settings, retention and export/delete controls.
- Use managed accounts, MFA, supported devices, encryption, updates and backups.
- Avoid recording people without an appropriate notice/permission process.
- Keep a human owner for factual and customer-facing review.
- Compare workflow time saved against subscription, device, support and training cost.

### Enterprise/team procurement extension

For a multi-office or larger buyer, add fleet enrollment/staging, identity integration, asset inventory, application compatibility, standard images, shipping, spare/loaner pool, lifecycle refresh, support geography/SLA, deployment capacity, accessibility, sustainability and exit/data portability. Require a like-for-like written quote; public retail price is not a fleet quote. Gearlist can structure the comparison, but the customer should own supplier selection, purchasing, account ownership and acceptance.

## 4. Evaluation method

### Evidence labels

Every claim receives one label:

- **Tested:** measured by Gearlist or the buyer using the published protocol; include date, exact SKU, OS, software/model versions and conditions.
- **Vendor-stated:** published by the manufacturer or supplier; cite the source and access date.
- **Spec-derived:** reasonable implication from documented hardware, not measured performance.
- **Quote-required:** warranty, fleet pricing, deployment, stock or service term needs written supplier confirmation.
- **Unknown:** no adequate evidence yet.

Do not put “tested” on a family name when only one SKU was tested. Keep source evidence and results with the exact configuration.

### Hard gates before scoring

Record pass/fail/unknown for: supported OS and security updates; required business application/peripheral compatibility; minimum memory/storage; encryption and device-management capability; service/warranty suitable to the buyer; and the buyer’s data/workflow approval. A failed gate is not rescued by a high performance score. An unknown remains visible.

### Scored dimensions (1 to 5, with evidence confidence shown separately)

1. **Workload fit:** transcription and summarisation results, reported separately.
2. **Speed and capacity:** real-time factor/turnaround and concurrent jobs.
3. **Quality:** speech recognition and summary fidelity, including omissions and unsupported claims.
4. **Three-year cost:** device, upgrades, support, accessories, software, hosting, energy and staff/admin time; disclose assumptions.
5. **Supportability:** warranty, response/repair, loaners, local service and fleet provisioning.
6. **Security/administration fit:** manageability, encryption, identity, logging and update lifecycle.
7. **Upgrade/lifecycle:** verified RAM/SSD replaceability, repairability, supported life and end-of-life plan.
8. **Data/workflow fit:** assessed against the buyer’s own sector pack; never a generic compliance score.

Publish the dimension results and profile weights. Avoid one universal “best device” ranking. A value-focused SME and a regulated enterprise may weight cost and support differently, while still seeing the same evidence.

## 5. Reproducible test kit

1. Use a licensed, consented, synthetic or otherwise approved test recording. Publish the script, speaker count, accent/language, audio conditions and test-data rights; do not publish identifiable client audio or transcripts.
2. Provide a verified reference transcript. Report word error rate (WER) and a short error taxonomy (names, numbers, product terms, omissions, speaker attribution). Do not treat diarisation labels as proof of identity.
3. Use a fixed summary task and rubric: factual accuracy, coverage of decisions/actions/open questions, unsupported claims, correct names/numbers, readability and citation to transcript timestamps.
4. Record endpoint SKU, RAM/VRAM, OS, drivers, model/version, quantisation, settings, network state, audio length, runtime, energy/thermal behavior where available, and whether the test was local or cloud.
5. Repeat at least three runs for performance; report median and range. Test one job and the intended concurrency separately.
6. Have a human reviewer score summaries blind to device where practical. Publish rubric, sample size and limitations.
7. Label results **tested on this configuration**; do not extrapolate silently to a device family or a different model.

## 6. Weekly update and release governance

**Suggested cadence:** every Monday, automated collection of public prices, stock signals and product-page changes; human review before merging any material change. Automation creates a proposed change set, not a public truth.

- Preserve dated snapshots and source URLs; identify GST, shipping, configuration, promotion and availability assumptions.
- Never use credentials or bypass access controls to collect business-account pricing. Mark those fields **quote-required**.
- If page parsing fails or sources conflict, open an issue for review; do not convert a missing result into “unavailable.”
- Separate volatile price/stock fields from slower technical specifications and test results.
- Changelog each release: what changed, source/date, affected SKU, reviewer, reason and whether the result was retested.
- Publish a weekly data refresh only when reviewed; otherwise publish “no verified change” or “update delayed.”
- Version the core and sector packs independently so a sector-specific update does not silently alter the common method.
- Require two-person review for test results, sector guidance and changes to gates. Record conflicts of interest and sponsored/vendor-supplied equipment.
- Retire stale SKUs visibly; retain prior dated entries for comparison, not as current recommendations.

## 7. Open-source and reuse model

Recommended split for review:

- **Standard text and checklists:** Creative Commons Attribution 4.0 International (CC BY 4.0), so others may copy and adapt with attribution.
- **Evaluation scripts and automation:** Apache License 2.0, subject to dependency/license review.
- **Test data:** publish only if its own rights and privacy basis permit; prefer generated/synthetic material and publish the generation method.
- **Gearlist name and logo:** keep trademarks separate from the open license. Reuse of the standard should not imply Gearlist endorsement or certification.
- **Contributions:** require a contribution guide, source/evidence requirements, reviewer process, disclosure of vendor relationships and a clear way to correct or challenge a result.

Do not put a customer's name, staff, internal documents, client material or supplier-account discounts into a public copy of this standard. A named case study needs written approval from that organisation.

## 8. Proposed Gearlist expansion path

1. **Standard (public, reusable):** capability ladder, protocol, evidence labels, score dimensions and weekly changelog.
2. **Sector packs (public templates):** regulated/sensitive and general-SME checklists, clearly marked as decision aids rather than legal determinations.
3. **Team assessment (customer-specific):** inventory, requirements workshop, shortlisted configurations, risk/control mapping and a like-for-like quote template.
4. **Pilot and acceptance:** run the test kit against customer-approved workloads and acceptance criteria; document exceptions and rollback.
5. **Procurement support:** customer-controlled quote comparison, deployment/support evaluation and total-cost model. Disclose referral/commission arrangements and avoid implying independent ranking if Gearlist is paid by a supplier.
6. **Lifecycle review:** quarterly review of fleet, support, model changes and policy; weekly public price refresh remains separate from customer-specific revalidation.

The open standard can build trust and useful inbound interest, but search visibility may follow. Neither is a reason to bias a test result or present the page as a compliance badge.

## 9. First release checklist

- [ ] Confirm name and trademark use; approve CC BY 4.0 / Apache 2.0 split.
- [ ] Have security/privacy reviewer validate sector-pack language and jurisdiction notes.
- [ ] Freeze a test protocol and synthetic/approved test set before scoring products.
- [ ] Publish the evidence labels and mark all untested devices spec-derived.
- [ ] Use exact SKUs and dated public prices; quote-only fields remain explicitly unfilled.
- [ ] Review conflict-of-interest and supplier-sponsorship disclosures.
- [ ] Get written approval before naming any customer or using a client example.

## Sources for the first draft

- OAIC, [Guidance on privacy and the use of commercially available AI products](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/guidance-on-privacy-and-the-use-of-commercially-available-ai-products), accessed 11 Dec 2026.
- Australian Cyber Security Centre, [Essential Eight](https://www.cyber.gov.au/resources-business-and-government/essential-cyber-security/essential-eight), accessed 11 Dec 2026.
- ASIC, [RG 175: Licensing: Financial product advisers: conduct and disclosure](https://download.asic.gov.au/media/pqpe0hwc/rg175-published-21-november-2024-20241219.pdf), accessed 11 Dec 2026.
- NIST, [AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework), accessed 11 Dec 2026.
- Creative Commons, [Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/), accessed 11 Dec 2026.
- Apache Software Foundation, [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0), accessed 11 Dec 2026.
- OpenAI Whisper, [repository and model documentation](https://github.com/openai/whisper), accessed 11 Dec 2026.
