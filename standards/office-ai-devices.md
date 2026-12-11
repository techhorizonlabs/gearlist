# Office AI device standard

**Status:** Public standard draft for Australian buyers.  
**Updated:** 11 December 2026.  
**Purpose:** A vendor-neutral method to select, test and review office devices for AI supported work. This method is not a compliance certification or legal advice. Buyers remain responsible for approving devices and workflows for their data and obligations.

## 1. Selection principles

Select a complete office capability, not a processor name. A device must fit the work, approved applications, identity and management environment, support arrangements and three-year cost.

- Keep the device and AI service decisions separate. A capable laptop does not approve a tool or data use.
- Treat transcription and summarisation as separate workloads. Speech recognition converts audio to text; a language model interprets that text.
- Record exact model, configuration, SKU, Australian supplier, price including GST, stock observation date, warranty and service terms.
- Mark each claim as tested, vendor stated, specification derived, quote required or unknown.
- Do not promote a specification based estimate as a benchmark. Do not call a device compliant because it is local, encrypted or labelled AI PC.
- Use the same test method across vendors and publish limitations, not only a winner.

## 2. Scale the process to the organisation

The headcount bands are operating guidance, not regulatory thresholds. Complexity, risk and distributed offices can justify a more formal process at any size.

| Organisation size | Proportionate approach |
|---|---|
| 1 to 5 people | The owner can request, assess and approve a device, using a one-page record of workload, security needs, price and support. Ask an IT or professional adviser when the device or data risk is outside the owner's capability. |
| 6 to 20 people | Name an IT decision owner and a separate budget approver where practical. Keep one device and AI service register, standard specifications and a short approval record. |
| 21 to 100 people | Use a small cross-functional review group for material purchases, with named technology, business, security or privacy, finance and procurement roles. Keep a register, test evidence, exceptions and lifecycle review dates. |
| More than 100 people | Use formal procurement and architecture governance, delegated financial authority, security and privacy review, vendor management, service acceptance, asset lifecycle and documented exception controls. |

## 3. How to choose

### Define the work

Describe the user role and tasks: office applications, financial or specialist software, video meetings, recording, transcription, summarisation, virtual machines, development, graphics or local model inference. Estimate recording hours, document sizes, simultaneous jobs, mobility, battery needs and expected refresh period.

### Set the control and compatibility floor

The buyer identifies permitted data classes and approved AI services. Confirm the device supports the required operating system, business applications, printers, scanners, cameras, VPN, identity provider, management and security controls. Check accessibility and assistive technology needs. For sensitive workflows, consult the organisation's own privacy, security, legal and compliance owners.

### Compare the whole cost

Include the device, memory and storage configuration, dock, displays, software, deployment, management, warranty, repairs, spare pool, support, electricity for shared hosts and staff administration over three years. Use Australian prices including GST where available. A current public retail price is not a fleet quote.

### Choose the AI execution path

Decide whether a workflow should use an approved cloud service, local transcription on each endpoint, or a controlled shared local service. Compare actual data handling, latency, quality, capacity and administration. Do not assume a neural processing unit or an AI PC label makes local summarisation useful for the intended workload.

## 4. Capability ladder

| Level | Typical configuration | Suitable starting workload | Limit to make visible |
|---|---|---|---|
| Secure baseline | Managed business laptop, Windows Pro or managed macOS, 16 GB memory and 512 GB SSD where the workload permits | Office work and approved cloud AI with human review | Not a local AI workstation. Confirm that memory and storage are sufficient for the user's applications and lifecycle. |
| Mid tier | Business laptop, 32 GB memory and 1 TB SSD | Multitasking, local batch transcription, approved cloud or shared service summarisation | Local transcription speed varies with model, audio, thermal limits and processor. Not a multi user inference server. |
| Future ready | Repairable or upgradeable business laptop, 32 GB or more, 1 TB or more, verified service manual and parts availability | Longer service life, replaceable storage or memory where supported, heavier professional workloads | Upgradeability is exact SKU and generation specific. Soldered memory cannot be upgraded later. Higher RAM does not mean dedicated GPU memory. |
| Enterprise high-end | High-memory Apple Silicon host or supported NVIDIA workstation or server, with controlled service access | Shared queued transcription and summarisation after measured demand justifies a host | Hardware is only one component. Identity, matter permissions, network design, patching, audit, backup, support and model operations remain necessary. |

## 5. Processor and platform comparison

| Platform | Potential strengths | Compatibility and lifecycle checks |
|---|---|---|
| AMD Ryzen and Ryzen AI, x86 Windows | Strong price to performance options; broad compatibility with traditional Windows business software | Exact SKU, memory configuration, cooling, battery, driver and business support determine results. An NPU is not proof that an application runs locally on it. |
| Intel Core Ultra, x86 Windows | Broad Windows compatibility, business laptop availability and integrated graphics or NPU in selected models | Compare exact generation, sustained performance, memory and support terms. A processor family name is not a benchmark. |
| Qualcomm Snapdragon, Windows on ARM | Efficient mobile designs and capable integrated AI acceleration in supported systems | Confirm every finance, accounting, VPN, printer, scanner, browser plug in and security agent. Some x86 applications use emulation; peripherals and drivers may not. Check native support before fleet selection. |
| Apple Silicon, macOS | Strong performance per watt and unified memory that can support local model experiments | Memory is not upgradeable after purchase. Check financial software, identity, MDM, backup, peripherals and support ownership. Unified memory is shared by the system and GPU. |
| NVIDIA GPU system | Strong parallel compute and broad support for GPU inference software | Choose VRAM for the target model and concurrent jobs; validate system RAM, power, cooling, drivers, noise, warranty and who patches the model stack. A workstation is not automatically a supported server. |

## 6. Evidence and test labels

- **Tested:** Gearlist or a buyer ran the published protocol on the exact configuration. Publish date, firmware and software versions, workload, conditions and results.
- **Vendor stated:** A manufacturer or supplier claim with its source and access date.
- **Specification derived:** An estimate from published specifications, not measured performance.
- **Quote required:** Fleet price, stock, staging, onsite service, repair response or loaner term needs written supplier confirmation.
- **Unknown:** Adequate evidence is not available.

Each listing includes its exact Australian SKU and configuration. Test evidence for one configuration does not automatically apply to every device in the family.

## 7. Repeatable test method

Use synthetic, licensed or otherwise approved recordings and documents. Do not publish client audio, personal information or confidential transcripts.

- Publish the test script, language, speakers, recording length, room or call conditions and data rights.
- Compare speech recognition against a checked transcript. Report word error rate and a short error list covering names, numbers, omissions and speaker attribution.
- Score summaries for factual accuracy, coverage, unsupported claims, action extraction, readability and source references.
- Record exact hardware, operating system, application, model and version, quantisation, configuration, network state, input size, run time, concurrent jobs and any resource or thermal observations.
- Repeat performance runs at least three times and report median and range.
- Have a human reviewer check the summary. Speaker labels and generated summaries are not independent proof of identity or fact.
- Keep local, cloud and hybrid results distinct. State when a test is specification derived rather than run on physical hardware.

## 8. Quarterly review

Gearlist reviews the standard and recommendations quarterly. The review covers availability from Australian supply channels, AUD prices including GST, exact configuration, stock observation date, Australian warranty and service, operating system support, compatibility, current AI model and service terms, and published test evidence.

- Use the manufacturer's Australian store or Australian retailers and business suppliers such as Officeworks, JB Hi Fi, Umart, Scorptec, MSY, Centre Com, Mwave and Data#3.
- Exclude grey imports and overseas only products from recommended Australian picks.
- Record prices with access date, GST status, stock status and configuration. Do not imply a public price is a fleet discount.
- Verify onsite service, local repair arrangements, response time, loan equipment and support coverage from written Australian terms. Mark unconfirmed terms as unknown or quote required.
- If a page cannot be checked or sources conflict, say so. Do not convert a failed check into a claim of no stock.
- Keep prior dated results for context and mark superseded models clearly.
- State what changed, why, source, reviewer and whether hardware was retested.

## 9. Australian references

- [Australian Cyber Security Centre Essential Eight](https://www.cyber.gov.au/resources-business-and-government/essential-cyber-security/essential-eight)
- [Officeworks for Business](https://www.officeworks.com.au/campaigns/officeworksforbusiness)
- [JB Hi Fi Business](https://www.jbhifibusiness.com.au/)
- [Umart Corporate](https://www.umart.com.au/corporate/services)
- [Scorptec Corporate](https://www.scorptec.com.au/register)
- [MSY Technology](https://www.msy.com.au/)
- [Centre Com](https://www.centrecom.com.au/)
- [Mwave](https://www.mwave.com.au/)
- [Data#3 Microsoft Surface](https://www.data3.com/partners/microsoft/microsoft-surface-devices-family/)
