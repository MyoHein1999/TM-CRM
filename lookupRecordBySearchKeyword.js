async function lookupRecordBySearchKeywordODS(executionContext) {

    var formContext = executionContext.getFormContext();
    var hotlineType = formContext.getAttribute("tm_hotlinetype")?.getValue();
    var caseOriginCode = formContext.getAttribute("caseorigincode")?.getValue();
    var keywordType = formContext.getAttribute("tm_searchkeywords")?.getValue();
    var mobileno = formContext.getAttribute("tm_mobilenumber").getValue();
    const regex = /^[0-9]{8}$/;

    console.log("lookupRecordBySearchKeyword triggered");
    console.log("Hotline Type:", hotlineType);
    console.log("Keyword Type:", keywordType);

    formContext.ui.clearFormNotification(); 

    // ----- Client-related fields -----
    var lookupField = formContext.getAttribute("tm_client");
    var clientProfileLookupAttr = formContext.getAttribute("tm_newclientprofiles");
    var clientNoAttr = formContext.getAttribute("tm_clientnumber");
    var clientNameAttr = formContext.getAttribute("tm_client_name");
    var clientNricAttr = formContext.getAttribute("tm_clientnric");
    var clientEmailAttr = formContext.getAttribute("tm_clientemail");
    var clientDOB = formContext.getAttribute("tm_clientdob");
    var clientResidentialAddr = formContext.getAttribute("tm_clientresidentialaddress");
    var clientMailingAddr = formContext.getAttribute("tm_clientmailingaddress");

     // ----- Adviser-related fields -----
    var adviserLookup = formContext.getAttribute("tm_adviserods");
    var adviserProfileAgentLookupAttr = formContext.getAttribute("tm_adviserprofileagent");
    var adviserProfileFirmLookupAttr = formContext.getAttribute("tm_adviserprofilefirm");
    var agentName = formContext.getAttribute("tm_agentname");
    var agentCodeAttr = formContext.getAttribute("tm_agentcode");
    var firmNameAttr = formContext.getAttribute("tm_firmname");
    var adviserEmailAttr = formContext.getAttribute("emailaddress");

    var policyLookupAttr = formContext.getAttribute("tm_policynumberlookup");

    var searchInput = null;

    if (keywordType === 1) { // Mobile
        searchInput = formContext.getAttribute("tm_mobilenumber")?.getValue();
        console.log("Search Type: Mobile");
    } else if (keywordType === 2) { // Policy Number
        searchInput = formContext.getAttribute("tm_policynumber")?.getValue();
        console.log("Search Type: Policy Number");
    } else if (keywordType === 3) { // Email
        searchInput = formContext.getAttribute("tm_searchemail")?.getValue();
        console.log("Search Type: Email");
    } else if (keywordType === 4) { // Agent Code
        searchInput = formContext.getAttribute("tm_searchagentcode")?.getValue();
        console.log("Search Type: Agent Code");
    } else if (keywordType === 5) { // Client NRIC
        searchInput = formContext.getAttribute("tm_searchclientnric")?.getValue();
        console.log("Search Type: Client NRIC");
    }
    else if (keywordType === 6) { // Client Number
        searchInput = formContext.getAttribute("tm_searchclientnumber")?.getValue();
        console.log("Search Type: Client Number");
    }

    console.log("Search Input Value:", searchInput);

    // formContext.ui.clearFormNotification("searching");
    // formContext.ui.setFormNotification("🔍 Searching...", "INFO", "searching");

    if (caseOriginCode === 1) {
        if (hotlineType === 1) {
            console.log("➡️ Hotline (Policyholder) → Searching for CLIENT...");
            await searchClientOrPolicyByKeyword(keywordType, searchInput, formContext);
        } else if (hotlineType === 2) {
            console.log("➡️ Hotline (FA Helpdesk) → Searching for ADVISER...");
            await searchAdviserOrPolicyByKeyword(keywordType, searchInput, formContext);
        } else {
            console.warn("⚠️ Hotline Type not selected");
            formContext.ui.setFormNotification("⚠️ Please select a Hotline Type first.", "WARNING", "noHotlineType");
        }

    } else if ( 
        // For FA Helpdesk mailbox cases
        caseOriginCode === 2 && hotlineType === 2
    ) {
        console.log("FA Helpdesk mailbox → Searching for ADVISER...");
        await searchAdviserOrPolicyByKeyword(keywordType, searchInput, formContext);

    } else if (
        caseOriginCode === 2 ||
        caseOriginCode === 3 ||
        caseOriginCode === 4 ||
        caseOriginCode === 5 
    ) {
        console.log(`➡️ Origin: ${caseOriginCode} → Searching for CLIENT...`);
        await searchClientOrPolicyByKeyword(keywordType, searchInput, formContext);

    } else {
        console.warn("⚠️ Unknown Origin");
    }


    async function searchClientOrPolicyByKeyword(keywordType, searchInput, formContext) {
      console.log("🔸 searchClientOrPolicyByKeyword:", { keywordType, searchInput });
      let clientFetchXml = "";

      // -------------------------
      // Policy Search
      // -------------------------
      if (keywordType === 2) {
          await fetchClientByPolicy(searchInput);
          return;
      }


      // -------------------------
      // NRIC Search 
      // -------------------------
        if (keywordType === 5) {

            console.log("🔍 Searching by NRIC (Virtual Safe)");
            // Step 1 — CLNTPF (CLTS)
            try {
                const clntpfResult = await Xrm.WebApi.retrieveMultipleRecords(
                    "tm_clntpf",
                    `?$select=tm_clntnum,tm_clntcoy&$filter=tm_secuityno eq '${searchInput}'`
                );
            
                if (clntpfResult.entities.length === 0) {
                    console.log("❌ No CLNTPF record found with the given NRIC.");
                    handleNotFound();
                    return;
                }
            
                const client = clntpfResult.entities[0];
                const clientNum = client.tm_clntnum;
                const clientCoy = client.tm_clntcoy;
                console.log("✅ NRIC Found:", clientNum, clientCoy);

                // Step 2 — CLEXPF
                const clexpfResult = await Xrm.WebApi.retrieveMultipleRecords(
                    "tm_clexpf",
                    `?$select=tm_clexpfid,tm_clntnum,tm_clntpfx,tm_rmblphone,tm_rinternet
                    &$filter=tm_clntnum eq '${clientNum}' and tm_clntcoy eq '${clientCoy}'&$top=1`
                );
            
                if (!clexpfResult || clexpfResult.entities.length === 0) {
                    console.log("❌ No CLEXPF record found for the client.");
                    handleNotFound();
                    return;
                }

                console.log("✅ CLEXPF Found:", clexpfResult.entities[0]);
            
                await populateClient(clexpfResult.entities[0]);
            
            } catch (error) {
            
                console.error("❌ NRIC Search Error:", error.message);
                handleNotFound();
            
            }
            return; 
        }
        // -------------------------
        // Mobile / Email Search
        // -------------------------
        else {

            let fetchConditionAttr = "tm_rmblphone";
            let fetchOperator = "eq";
            let fetchValue = searchInput;

            // Email
            if (keywordType === 3) {
                fetchConditionAttr = "tm_rinternet";
                fetchOperator = "like";
                fetchValue = "%" + searchInput + "%";
            }

            // -----------------
            // Client Number
            // -----------------
            else if (keywordType === 6) {

                console.log("🔍 Searching by Client Number");

                fetchConditionAttr = "tm_clntnum";
                fetchOperator = "eq";
                fetchValue = searchInput;
            }

            console.log("🔍 Searching by:", fetchConditionAttr);

            clientFetchXml = [
                "<fetch top='1'>",
                "  <entity name='tm_clexpf'>",

                "    <attribute name='tm_clexpfid'/>",
                "    <attribute name='tm_clntnum'/>",
                "    <attribute name='tm_clntpfx'/>",
                "    <attribute name='tm_rmblphone'/>",
                "    <attribute name='tm_rinternet'/>",

                "    <filter>",
                "      <condition attribute='", fetchConditionAttr,
                "' operator='", fetchOperator,
                "' value='", fetchValue, "'/>",
                "    </filter>",

                "  </entity>",
                "</fetch>"
            ].join("");
      }

      console.log("Client FetchXML:", clientFetchXml);

      // -------------------------
      // Execute
      // -------------------------
        try{
            const result = await Xrm.WebApi.retrieveMultipleRecords(
                "tm_clexpf",
                "?fetchXml=" + encodeURIComponent(clientFetchXml)
            );
            
            if(result.entities.length > 0){
                console.log("✅ Client found:", result.entities[0]);
                await populateClient(result.entities[0]);
                console.log("Awaiting Client population completed.");
            }else{
                console.log("❌ No client found with the given keyword.");
                handleNotFound();
            }
        }catch(error){
            console.error(error.message);
            handleNotFound();
        }
    }


    async function searchAdviserOrPolicyByKeyword(keywordType, searchInput, formContext) {
        console.log("🔸 searchAdviserOrPolicyByKeyword called:", { keywordType, searchInput });

        
        // -----------------------
        // 1️⃣ Search Adviser by Policy Number
        // -----------------------
        if (keywordType === 2) {
            console.log("1️⃣ Searching Adviser by Policy Number:", searchInput);

            // --- Step 1: Fetch Policy ---
            var policyFetchXml = [
                "<fetch top='1'>",
                "  <entity name='tm_chdrpf'>",
                "    <attribute name='tm_chdrpfid'/>",
                "    <attribute name='tm_chdrnum'/>",
                "    <attribute name='tm_chdrcoy'/>",
                "    <attribute name='tm_agntnum'/>", // Adviser number
                "    <attribute name='tm_validflag'/>",
                "    <filter type='and'>",
                "      <condition attribute='tm_chdrnum' operator='eq' value='", searchInput, "'/>",
                "      <condition attribute='tm_validflag' operator='ne' value='2'/>",
                "    </filter>",
                "  </entity>",
                "</fetch>"
            ].join("");

            console.log("Policy FetchXML:", policyFetchXml);

            try {

                const policyResult = await Xrm.WebApi.retrieveMultipleRecords(
                    "tm_chdrpf",
                    "?fetchXml=" + encodeURIComponent(policyFetchXml)
                );

                console.log("Policy search result:", policyResult);

                if (policyResult.entities.length > 0 && policyResult.entities[0].tm_agntnum) {

                    var policy = policyResult.entities[0];
                    var agentCode = policyResult.entities[0].tm_agntnum;
                    var agentCoy = policyResult.entities[0].tm_chdrcoy;

                    console.log("Adviser Agent Code found from policy:", agentCode,"|",agentCoy);

                    // --- Step 2: Fetch Adviser (ZCNXPF) ---
                    var adviserFetchXml = [
                    "<fetch top='1'>",
                    "  <entity name='tm_zcnxpf'>",
                    "    <attribute name='tm_agntnum'/>",
                    "    <attribute name='tm_agntcoy'/>",
                    "    <attribute name='tm_zlintadr01'/>", 
                    "    <attribute name='tm_zcnxpfid'/>",  
                    "    <attribute name='tm_validflag'/>",
                    "    <filter type='and'>",
                    "      <condition attribute='tm_agntnum' operator='eq' value='", agentCode, "'/>",
                    "      <condition attribute='tm_agntcoy' operator='eq' value='", agentCoy, "'/>",
                    "      <condition attribute='tm_validflag' operator='eq' value='1'/>",
                    "    </filter>",
                    "  </entity>",
                    "</fetch>"
                    ].join("");

                    try {

                        const adviserResult = await Xrm.WebApi.retrieveMultipleRecords(
                            "tm_zcnxpf",
                            "?fetchXml=" + encodeURIComponent(adviserFetchXml)
                        );

                        console.log("Adviser search result:", adviserResult);

                        if (adviserResult.entities.length > 0) {

                            var adviser = {
                                tm_agntnum: adviserResult.entities[0].tm_agntnum,
                                tm_agntcoy: adviserResult.entities[0].tm_agntcoy,
                                tm_emailaddress: adviserResult.entities[0].tm_zlintadr01,
                                tm_zcnxpfid: adviserResult.entities[0].tm_zcnxpfid
                            };

                            // --- Step 3: Fetch Active License (AGLFPF) ---
                            var licenseFetchXml = [
                                "<fetch top='1'>",
                                "  <entity name='tm_aglfpf'>",
                                "    <attribute name='tm_agntnum'/>",
                                "    <attribute name='tm_agntcoy'/>",
                                "    <attribute name='tm_dtetrm'/>",
                                "    <filter type='and'>",
                                "      <condition attribute='tm_agntnum' operator='eq' value='", agentCode, "'/>",
                                "      <condition attribute='tm_agntcoy' operator='eq' value='", agentCoy, "'/>",
                                "      <condition attribute='tm_dtetrm' operator='eq' value='99999999'/>",
                                "    </filter>",
                                "  </entity>",
                                "</fetch>"
                            ].join("");

                            try {

                                const licenseResult = await Xrm.WebApi.retrieveMultipleRecords(
                                    "tm_aglfpf",
                                    "?fetchXml=" + encodeURIComponent(licenseFetchXml)
                                );

                                if (licenseResult.entities.length > 0) {
                                    console.log("✅ Adviser has active license:", licenseResult.entities[0]);
                                } else {
                                    console.warn("⚠️ Adviser has no active license");
                                }

                                await populateAdviser(adviser);

                            } catch (error) {

                                console.error("❌ Error retrieving license:", error.message);
                                await populateAdviser(adviser);

                            }

                        } else {

                            console.warn("⚠️ No adviser found for agent code:", agentCode);
                            handleAdviserNotFound();

                        }

                    } catch (error) {

                        console.error("❌ Error retrieving adviser:", error.message);
                        handleAdviserNotFound();

                    }

                } else {

                    console.warn("⚠️ No adviser info found in policy:", searchInput);
                    handleAdviserNotFound();

                }

            } catch (error) {

                console.error("❌ Error retrieving policy:", error.message);
                handleAdviserNotFound();
            }

            return;
        }

        // -----------------------
        // 2️⃣ Search Adviser by Agent Code 
        // -----------------------
        if (keywordType === 4) {
            console.log("Searching Adviser by Agent Code:", searchInput);

           var adviserFetchByCode = [
                "<fetch top='1'>",
                "  <entity name='tm_zcnxpf'>",

                "    <attribute name='tm_agntnum'/>",       
                "    <attribute name='tm_zlintadr01'/>",     

                "    <filter type='and'>",
                "      <condition attribute='tm_agntnum' operator='eq' value='", searchInput, "'/>",
                "      <condition attribute='tm_validflag' operator='eq' value='1'/>",
                "    </filter>",

                "    <link-entity name='tm_aglfpf'",
                "                 from='tm_agntnum'",
                "                 to='tm_agntnum'",
                "                 link-type='inner'",
                "                 alias='lic'>",
                "      <filter>",
                "        <condition attribute='tm_dtetrm' operator='eq' value='99999999'/>",
                "      </filter>",
                "    </link-entity>",

                "    <order attribute='tm_agntnum'/>",
                "  </entity>",
                "</fetch>"
            ].join("");


            try {
                const result = await Xrm.WebApi.retrieveMultipleRecords(
                    "tm_zcnxpf",
                    "?fetchXml=" + encodeURIComponent(adviserFetchByCode)
                );

                if (result.entities.length > 0) {
                    await populateAdviser(result.entities[0]);
                } else {
                    handleAdviserNotFound();
                }
            } catch (error) {
                console.error("❌ Error searching adviser by agent code:", error.message);
                handleAdviserNotFound();
            }

            return; 
        }

        // -----------------------
        // 3️⃣ Search Adviser by Mobile or Email
        // -----------------------
        var fetchConditionAttr = "tm_zmblphne01";
        if (keywordType === 3) fetchConditionAttr = "tm_zlintadr01";

        console.log("Searching Adviser by:", fetchConditionAttr, "=", searchInput);

        var adviserFetchXml = [
            "<fetch top='1'>",
            "  <entity name='tm_zcnxpf'>",
            "    <attribute name='tm_agntnum'/>",
            "    <attribute name='tm_zlintadr01'/>",
            "    <filter type='and'>",
            "      <condition attribute='", fetchConditionAttr, "' operator='eq' value='", searchInput, "'/>",
            "      <condition attribute='tm_validflag' operator='eq' value='1'/>",
            "    </filter>",
            "    <link-entity name='tm_aglfpf' from='tm_agntnum' to='tm_agntnum' link-type='inner' alias='lic'>",
            "      <filter>",
            "        <condition attribute='tm_dtetrm' operator='eq' value='99999999'/>",
            "      </filter>",
            "    </link-entity>",
            "    <order attribute='tm_agntnum' descending='true' />", 
            "  </entity>",
            "</fetch>"
        ].join("");

        try {
            const result = await Xrm.WebApi.retrieveMultipleRecords(
                "tm_zcnxpf",
                "?fetchXml=" + encodeURIComponent(adviserFetchXml)
            );

            if (result.entities.length > 0) {
                console.log("ADVISER CODE: ", result.entities[0]);
                await populateAdviser(result.entities[0]);
            } else {
                handleAdviserNotFound();
            }
        
        } catch (error) {

            console.error("❌ Error retrieving adviser:", error.message);
            handleAdviserNotFound();
        }
    }

    async function fetchClientByPolicy(searchInput) {
        console.log("🔍 Search by Policy:", searchInput);
        // ===============================
        // STEP 1: Get Policy
        // ===============================
        var policyFetchXml = [
            "<fetch top='1'>",
            "  <entity name='tm_chdrpf'>",
            "    <attribute name='tm_chdrnum'/>",
            "    <attribute name='tm_chdrcoy'/>",
            "    <attribute name='tm_cownnum'/>",
            "    <attribute name='tm_cowncoy'/>",
            "    <filter>",
            "      <condition attribute='tm_chdrnum' operator='eq' value='", searchInput, "'/>",
            "      <condition attribute='tm_validflag' operator='eq' value='1'/>",
            "    </filter>",
            "  </entity>",
            "</fetch>"
        ].join("");


        
        try {
            
            const policyResult = await Xrm.WebApi.retrieveMultipleRecords(
                "tm_chdrpf",
                "?fetchXml=" + encodeURIComponent(policyFetchXml)
            );
            
            if (policyResult.entities.length === 0) {
                console.warn("❌ Policy not found");
                handleNotFound();
                return;
            }

            var policy = policyResult.entities[0];

            var chdrNum  = policy.tm_chdrnum;
            var chdrCoy  = policy.tm_chdrcoy;
            var ownerNum = policy.tm_cownnum;
            var ownerCoy = policy.tm_cowncoy;

            console.log("✅ Policy Found:", policy);
            // policyLookupAttr.setValue([{
            //     id: policy.tm_chdrpfid,
            //     name: policy.tm_chdrnum,
            //     entityType: "tm_chdrpf"
            // }]);

            //policyLookupAttr.fireOnChange();
            await fetchDAClient(chdrNum, chdrCoy, ownerNum, ownerCoy);
        
        }catch (error) {
            console.error("❌ Policy Error:", error.message);
            handleNotFound();
        }
    }

    async function fetchDAClient(chdrNum, chdrCoy, ownerNum, ownerCoy) {
        // ===============================
        // STEP 2: Get DA from CLRR
        // ===============================
        var clrrFetchXml = [
            "<fetch top='1'>",
            "  <entity name='tm_clrrpf'>",
            "    <attribute name='tm_clntnum'/>",
            "    <attribute name='tm_clntcoy'/>",
            "    <filter>",
            "      <condition attribute='tm_forenum' operator='eq' value='", chdrNum, "'/>",
            "      <condition attribute='tm_forecoy' operator='eq' value='", chdrCoy, "'/>",
            "      <condition attribute='tm_clrrrole' operator='eq' value='DA'/>",
            "      <condition attribute='tm_usedtobe' operator='eq' value=' '/>",
            "    </filter>",
            "  </entity>",
            "</fetch>"
        ].join("");


        try {

            const clrrResult = await Xrm.WebApi.retrieveMultipleRecords(
                "tm_clrrpf",
                "?fetchXml=" + encodeURIComponent(clrrFetchXml)
            );

            var targetNum, targetCoy;

            // If DA exists → use DA
            if (clrrResult.entities.length > 0) {
                var da = clrrResult.entities[0];
                targetNum = da.tm_clntnum;
                targetCoy = da.tm_clntcoy;
                console.log("DA Found:", da);
            }
            else {
                targetNum = ownerNum;
                targetCoy = ownerCoy;
                console.log("⚠️ No DA → Using Owner");
            }

            if (!targetNum || !targetCoy) {
                console.warn("❌ No valid client info");
                handleNotFound();
                return;
            }

            await fetchClientProfile(targetNum, targetCoy);

        } catch (error) {

            console.error("❌ CLRR Error:", error.message);
            handleNotFound();

        }
    }

    async function fetchClientProfile(clientNum, clientCoy) {
        // ===============================
        // STEP 3: Get Client Profile
        // ===============================

        var clientFetchXml = [
            "<fetch top='1'>",
            "  <entity name='tm_clexpf'>",
            "    <attribute name='tm_clexpfid'/>",
            "    <attribute name='tm_clntnum'/>",
            "    <attribute name='tm_clntpfx'/>",
            "    <attribute name='tm_rmblphone'/>",
            "    <attribute name='tm_rinternet'/>",
            "    <filter>",
            "      <condition attribute='tm_clntnum' operator='eq' value='", clientNum, "'/>",
            "      <condition attribute='tm_clntcoy' operator='eq' value='", clientCoy, "'/>",
            "    </filter>",
            "  </entity>",
            "</fetch>"
        ].join("");


        try {

            const result = await Xrm.WebApi.retrieveMultipleRecords(
                "tm_clexpf",
                "?fetchXml=" + encodeURIComponent(clientFetchXml)
            );

            if (result.entities.length > 0) {
                console.log("✅ Client Found:", result.entities[0]);
                await populateClient(result.entities[0]);
            }
            else {
                console.warn("❌ Client Not Found");
                handleNotFound();
            }

        } catch (error) {

            console.error("❌ Client Error:", error.message);
            handleNotFound();

        }
    }

    async function populateClient(client) {
        console.log("Populating client data:", client);
        formContext.ui.clearFormNotification("searching");
         
        //lookupField.setValue([{ id: client.tm_clientid, name: client.tm_name, entityType: "tm_client" }]);
        lookupField.setValue([{
            id: client.tm_clexpfid,
            name: client.tm_clntnum,
            entityType: "tm_clexpf"
        }]);


        //formContext.getAttribute("tm_client").fireOnChange();
        await onClientChange(executionContext);

        clientNoAttr.setValue(null);
        clientNameAttr.setValue(null);
        clientNricAttr.setValue(null);
        clientEmailAttr.setValue(null);
        clientDOB.setValue(null);
        clientResidentialAddr.setValue(null);
        clientMailingAddr.setValue(null);

        // hide client fields
        ["tm_clientnumber","tm_client_name", "tm_clientnric", "tm_clientemail", "tm_clientdob", "tm_clientresidentialaddress", "tm_clientmailingaddress"]
            .forEach(ctrl => formContext.getControl(ctrl).setVisible(false));

        formContext.ui.setFormNotification("✅ Client found.", "INFO", "clientFound");

    }

    function handleNotFound() {
        console.log("Client not found. Showing manual entry fields.");
        formContext.ui.clearFormNotification("searching");
        lookupField.setValue(null);
        clientProfileLookupAttr.setValue(null);
        
        //formContext.getControl("tm_clientnumber").setDisabled(true);
        ["tm_clientnumber","tm_client_name", "tm_clientnric", "tm_clientemail", "tm_clientdob", "tm_clientresidentialaddress", "tm_clientmailingaddress"]
                .forEach(ctrl => formContext.getControl(ctrl).setVisible(true));
        formContext.ui.setFormNotification("❌ Client not found.", "WARNING", "clientNotFound");
    }

    async function populateAdviser(adviser) {
        console.log("Adviser RESULT: ", adviser);
        formContext.ui.clearFormNotification("searching");

        adviserLookup.setValue([{ id: adviser.tm_zcnxpfid, name: adviser.tm_agntnum, entityType: "tm_zcnxpf" }]);
         formContext.getAttribute("tm_adviserods").fireOnChange();
        //hide adviser fields
        formContext.getControl("tm_agentname").setVisible(false);
        formContext.getControl("tm_agentcode").setVisible(false);
        formContext.getControl("tm_firmname").setVisible(false);
        formContext.getControl("emailaddress").setVisible(false);

        agentName.setRequiredLevel("none");
        agentCodeAttr.setRequiredLevel("none");
        firmNameAttr.setRequiredLevel("none");
        adviserEmailAttr.setRequiredLevel("none");

        formContext.ui.setFormNotification("✅ Adviser found.", "INFO", "clientFound");

    }

    function handleAdviserNotFound() {
        formContext.ui.clearFormNotification("searching");
        adviserLookup.setValue(null);
        adviserProfileAgentLookupAttr.setValue(null);
        adviserProfileFirmLookupAttr.setValue(null);
        
        formContext.getControl("tm_agentname").setVisible(true);
        formContext.getControl("tm_agentcode").setVisible(true);
        formContext.getControl("tm_firmname").setVisible(true);
        formContext.getControl("emailaddress").setVisible(true);

        formContext.ui.setFormNotification("❌ Adviser not found. Please enter details manually.", "WARNING", "clientNotFound");
    }
        
}