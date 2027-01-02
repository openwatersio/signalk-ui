#!/bin/bash
# Turns off the services of a simulator that neither the app nor its tests use, such as Siri, wallpapers and Health. It
# then takes less than half the memory. The simulator has to be shut down, and keeps this until it is deleted.
#
#   scripts/slim-simulator.sh <the simulator's id>
#
# The list is from https://github.com/MobAI-App/simslim (MIT, see there), without its groups for search, iCloud, the App Store
# and push, and the web, which the file pickers, saved passwords, push and web apps need.
set -euo pipefail
id=${1:?Name the simulator by its id.}
state=$(xcrun simctl list devices -j | jq -r --arg id "$id" '.devices[][] | select(.udid == $id).state')
[ "$state" = Shutdown ] || { echo "Shut the simulator $id down first. It is ${state:-not there}." >&2; exit 1; }
# Where CoreSimulator keeps what `launchctl disable` turned off in a simulator. It reads this as the simulator starts.
folder=/private/var/tmp/com.apple.CoreSimulator.SimDevice.$id
file=$folder/disabled.plist
mkdir -p -m 700 "$folder"
known='{}'
if [ -f "$file" ]; then known=$(plutil -convert json -o - "$file"); fi
new=$(mktemp "$folder/disabled.XXXXXX")
grep -o '^com\.apple\.[^ ]*' <<'END' | jq -Rn --argjson known "$known" '$known + ([inputs | {(.): true}] | add)' | plutil -convert xml1 -o "$new" -
com.apple.ClipServices.clipserviced
com.apple.FamilyControlsAgent
com.apple.GameController.gamecontrollerd
com.apple.MapKit.SnapshotService
com.apple.Maps.geocorrectiond
com.apple.Maps.mapspushd
com.apple.Maps.mapssyncd
com.apple.PosterBoard
com.apple.RemoteManagementAgent
com.apple.ScreenTimeAgent
com.apple.ScreenTimeSettingsAgent
com.apple.StatusKitAgent
com.apple.UsageTrackingAgent
com.apple.accessibility.axassetsd
com.apple.activityawardsd
com.apple.activitysharingd
com.apple.announced
com.apple.ap.adprivacyd
com.apple.ap.promotedcontentd
com.apple.askpermissiond
com.apple.asktod
com.apple.assetsd
com.apple.assetsd.nebulad
com.apple.assistant_cdmd
com.apple.assistant_service
com.apple.avatarsd
com.apple.businessservicesd
com.apple.calaccessd
com.apple.carkitd
com.apple.chronod
com.apple.companiond
com.apple.contacts.postersyncd
com.apple.contactsd
com.apple.coreidvd
com.apple.corespeechd
com.apple.countryd
com.apple.dataaccess.dataaccessd
com.apple.deviceaccessd
com.apple.devicecheckd
com.apple.diagnosticextensionsd
com.apple.email.maild
com.apple.exchangesyncd
com.apple.facetimemessagestored
com.apple.familycircled
com.apple.familynotification
com.apple.feedbackd
com.apple.findmy.findmylocated
com.apple.finhealthd
com.apple.fitcore
com.apple.fitcore.session
com.apple.fitnesscoachingd
com.apple.fitnessintelligenced
com.apple.followupd
com.apple.gamesaved
com.apple.generativeexperiencesd
com.apple.geoanalyticsd
com.apple.healthappd
com.apple.healthcontentd
com.apple.healthd
com.apple.healtheventsd
com.apple.healthrecordsd
com.apple.homed
com.apple.homeeventsd
com.apple.identityservicesd
com.apple.ids_simd
com.apple.imautomatichistorydeletionagent
com.apple.imcore.imtransferagent
com.apple.imdpersistence.IMDPersistenceAgent
com.apple.ind
com.apple.intelligencecontextd
com.apple.intelligenceflowd
com.apple.intelligenceplatformd
com.apple.intelligencetasksd
com.apple.jetpackassetd
com.apple.knowledgeconstructiond
com.apple.linkd
com.apple.liveactivitiesd
com.apple.managedassetsd
com.apple.managedconfiguration.passcodenagd
com.apple.maps.destinationd
com.apple.mediaanalysisd
com.apple.mediaanalysisd.service
com.apple.medialibraryd
com.apple.mediastream.mstreamd
com.apple.merchantd
com.apple.mlhostd
com.apple.mlruntimed
com.apple.mobileassetd
com.apple.modelcatalogd
com.apple.modelmanagerd
com.apple.naturallanguaged
com.apple.navd
com.apple.newsd
com.apple.parsec-fbf
com.apple.parsecd
com.apple.peopled
com.apple.photoanalysisd
com.apple.photosface
com.apple.proactiveeventtrackerd
com.apple.purplebuddy.budd
com.apple.rapportd
com.apple.remindd
com.apple.remotemanagementd
com.apple.replicatord
com.apple.rtcreportingd
com.apple.securityuploadd
com.apple.siri.acousticsignature
com.apple.siri.context.service
com.apple.siriactionsd
com.apple.siriinferenced
com.apple.siriknowledged
com.apple.sirittsd
com.apple.sociallayerd
com.apple.speechmodeltrainingd
com.apple.stickersd
com.apple.storagedatad
com.apple.suggestd
com.apple.telephonyutilities.callservicesd
com.apple.textunderstandingd
com.apple.tipsd
com.apple.triald
com.apple.tvremoted
com.apple.voicebankingd
com.apple.voiced
com.apple.wcd
com.apple.weatherd
END
chmod 644 "$new"
mv "$new" "$file"
