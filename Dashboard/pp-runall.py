"""
pp-runall.py
Runs country update scripts by batch with Claude Haiku monitoring.
Usage: python3 pp-runall.py [batch_num]
  batch_num: 1=ad-hoc/volatile, 2=weekly, 3=bi-weekly, 4=monthly, 5=irregular
  (no arg = run all)
"""

import subprocess
import sys
import os
import anthropic
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

SCRIPTS = [
    # Alphabetical: All 196 countries (comprehensive list)
    'add_afghanistan.py',
    'add_albania.py',
    'add_algeria.py',
    'add_andorra.py',
    'add_angola.py',
    'add_antiguaandbarbuda.py',
    'add_argentina.py',
    'add_armenia.py',
    'add_australia.py',
    'add_austria.py',
    'add_azerbaijan.py',
    'add_bahamas.py',
    'add_bahrain.py',
    'add_bangladesh.py',
    'add_barbados.py',
    'add_belarus.py',
    'add_belgium.py',
    'add_belize.py',
    'add_benin.py',
    'add_bhutan.py',
    'add_bolivia.py',
    'add_bosniaherzegovina.py',
    'add_botswana.py',
    'add_brazil.py',
    'add_brunei.py',
    'add_bulgaria.py',
    'add_burkinfaso.py',
    'add_burundi.py',
    'add_caboverde.py',
    'add_cambodia.py',
    'add_cameroon.py',
    'add_canada.py',
    'add_chad.py',
    'add_chile.py',
    'add_china.py',
    'add_colombia.py',
    'add_comoros.py',
    'add_congo.py',
    'add_costarica.py',
    'add_coted\'ivoire.py',
    'add_croatia.py',
    'add_cuba.py',
    'add_cyprus.py',
    'add_czechia.py',
    'add_democraticrepublicofthecongo.py',
    'add_denmark.py',
    'add_djibouti.py',
    'add_dominica.py',
    'add_dominicranrepublic.py',
    'add_drc.py',
    'add_ecuador.py',
    'add_egypt.py',
    'add_elsalvador.py',
    'add_equatorialguinea.py',
    'add_eritrea.py',
    'add_estonia.py',
    'add_eswatini.py',
    'add_ethiopia.py',
    'add_fiji.py',
    'add_finland.py',
    'add_france.py',
    'add_gabon.py',
    'add_gambia.py',
    'add_georgia.py',
    'add_germany.py',
    'add_ghana.py',
    'add_greece.py',
    'add_grenada.py',
    'add_guatemala.py',
    'add_guinea.py',
    'add_guineabissau.py',
    'add_guyana.py',
    'add_haiti.py',
    'add_honduras.py',
    'add_hongkong.py',
    'add_hungary.py',
    'add_iceland.py',
    'add_india.py',
    'add_indonesia.py',
    'add_iran.py',
    'add_iraq.py',
    'add_ireland.py',
    'add_israel.py',
    'add_italy.py',
    'add_ivorycoast.py',
    'add_jamaica.py',
    'add_japan.py',
    'add_jordan.py',
    'add_kazakhstan.py',
    'add_kenya.py',
    'add_kiribati.py',
    'add_kuwait.py',
    'add_kyrgyzstan.py',
    'add_laos.py',
    'add_latvia.py',
    'add_lebanon.py',
    'add_lesotho.py',
    'add_liberia.py',
    'add_libya.py',
    'add_liechtenstein.py',
    'add_lithuania.py',
    'add_luxembourg.py',
    'add_madagascar.py',
    'add_malawi.py',
    'add_malaysia.py',
    'add_maldives.py',
    'add_mali.py',
    'add_malta.py',
    'add_marshallislands.py',
    'add_mauritania.py',
    'add_mauritius.py',
    'add_mexico.py',
    'add_micronesia.py',
    'add_moldova.py',
    'add_monaco.py',
    'add_mongolia.py',
    'add_montenegro.py',
    'add_morocco.py',
    'add_mozambique.py',
    'add_myanmar.py',
    'add_namibia.py',
    'add_nauru.py',
    'add_nepal.py',
    'add_netherlands.py',
    'add_newzealand.py',
    'add_nicaragua.py',
    'add_niger.py',
    'add_nigeria.py',
    'add_northmacedonia.py',
    'add_norway.py',
    'add_oman.py',
    'add_pakistan.py',
    'add_palau.py',
    'add_panama.py',
    'add_papuanewguinea.py',
    'add_paraguay.py',
    'add_peru.py',
    'add_philippines.py',
    'add_poland.py',
    'add_portugal.py',
    'add_qatar.py',
    'add_republicofcongo.py',
    'add_republicofkorea.py',
    'add_romania.py',
    'add_russia.py',
    'add_rwanda.py',
    'add_saintlucia.py',
    'add_saintkittsandnevis.py',
    'add_saintvincentandthegrenadines.py',
    'add_samoa.py',
    'add_sanmarino.py',
    'add_saotomeandprincipe.py',
    'add_saudiarabia.py',
    'add_senegal.py',
    'add_serbia.py',
    'add_seychelles.py',
    'add_sierraleone.py',
    'add_singapore.py',
    'add_slovakia.py',
    'add_slovenia.py',
    'add_solomonislands.py',
    'add_somali.py',
    'add_southafrica.py',
    'add_southsudan.py',
    'add_spain.py',
    'add_srilanka.py',
    'add_sudan.py',
    'add_suriname.py',
    'add_sweden.py',
    'add_switzerland.py',
    'add_syria.py',
    'add_taiwan.py',
    'add_tajikistan.py',
    'add_tanzania.py',
    'add_thailand.py',
    'add_timorleste.py',
    'add_togo.py',
    'add_tonga.py',
    'add_trinidadandtobago.py',
    'add_tunisia.py',
    'add_turkey.py',
    'add_turkmenistan.py',
    'add_tuvalu.py',
    'add_uganda.py',
    'add_ukraine.py',
    'add_uae.py',
    'add_uk.py',
    'add_usa.py',
    'add_uruguay.py',
    'add_uzbekistan.py',
    'add_vanuatu.py',
    'add_vatican.py',
    'add_venezuela.py',
    'add_vietnam.py',
    'add_yemen.py',
    'add_zambia.py',
    'add_zimbabwe.py',
]

# ── BATCH DEFINITIONS (based on actual market price change frequency) ──
BATCHES = {
    1: {
        'name': 'AD-HOC/VOLATILE',
        'schedule': 'Every 2-3 days (Mon/Wed/Fri 6 AM SGT)',
        'countries': ['add_singapore.py', 'add_thailand.py', 'add_southkorea.py'],
    },
    2: {
        'name': 'WEEKLY OFFICIAL',
        'schedule': 'Every Tuesday 3 AM SGT',
        'countries': [
            'add_philippines.py', 'add_taiwan.py', 'add_hongkong.py',
            'add_usa.py', 'add_canada.py', 'add_brazil.py', 'add_australia.py',
            # EU-27 countries
            'add_austria.py', 'add_belgium.py', 'add_bulgaria.py', 'add_croatia.py',
            'add_cyprus.py', 'add_czechia.py', 'add_denmark.py', 'add_estonia.py',
            'add_finland.py', 'add_france.py', 'add_germany.py', 'add_greece.py',
            'add_hungary.py', 'add_ireland.py', 'add_italy.py', 'add_latvia.py',
            'add_lithuania.py', 'add_luxembourg.py', 'add_malta.py', 'add_netherlands.py',
            'add_poland.py', 'add_portugal.py', 'add_romania.py', 'add_slovakia.py',
            'add_slovenia.py', 'add_spain.py', 'add_sweden.py',
            # GlobalPetrolPrices.com weekly sources (~40+ countries)
            'add_algeria.py', 'add_andorra.py', 'add_angola.py', 'add_argentina.py',
            'add_armenia.py', 'add_azerbaijan.py', 'add_belarus.py', 'add_benin.py',
            'add_bolivia.py', 'add_bosniaherzegovina.py', 'add_botswana.py',
            'add_burkinafaso.py', 'add_burundi.py', 'add_cameroon.py', 'add_capeverde.py',
            'add_chile.py', 'add_colombia.py', 'add_dominicanrepublic.py',
            'add_ecuador.py', 'add_egypt.py', 'add_elsalvador.py',
            'add_georgia.py', 'add_ghana.py', 'add_guyana.py', 'add_iceland.py',
            'add_jamaica.py', 'add_jordan.py', 'add_kyrgyzstan.py', 'add_laos.py',
            'add_luxembourg.py', 'add_mitchell.py', 'add_moldova.py',
            'add_montenegro.py', 'add_morocco.py', 'add_newzealand.py',
            'add_nicaragua.py', 'add_nigeria.py', 'add_northmacedonia.py',
            'add_panama.py', 'add_paraguay.py', 'add_peru.py', 'add_saintlucia.py',
            'add_serbia.py', 'add_suriname.py', 'add_switzerland.py',
            'add_trinidadandtobago.py', 'add_tunisia.py', 'add_turkey.py',
            'add_uruguay.py',
        ],
    },
    3: {
        'name': 'BI-WEEKLY',
        'schedule': '1st & 16th at 6 AM SGT',
        'countries': ['add_pakistan.py'],
    },
    4: {
        'name': 'MONTHLY',
        'schedule': '1st of month at 6 AM SGT',
        'countries': [
            'add_indonesia.py', 'add_china.py', 'add_russia.py', 'add_mexico.py',
            'add_saudiarabia.py', 'add_uae.py',
            # African & island nations (monthly/irregular)
            'add_afghanistan.py', 'add_albania.py', 'add_antiguaandbarbuda.py',
            'add_bahamas.py', 'add_bahrain.py', 'add_bangladesh.py', 'add_barbados.py',
            'add_belize.py', 'add_bhutan.py', 'add_brunei.py', 'add_cambodia.py',
            'add_comoros.py', 'add_congo.py', 'add_costarica.py', 'add_coted\'ivoire.py',
            'add_cuba.py', 'add_democraticrepublicofthecongo.py', 'add_djibouti.py',
            'add_dominica.py', 'add_dominicanrepublic.py', 'add_drc.py',
            'add_equatorialguinea.py', 'add_eritrea.py', 'add_eswatini.py',
            'add_ethiopia.py', 'add_fiji.py', 'add_gabon.py', 'add_gambia.py',
            'add_grenada.py', 'add_guatemala.py', 'add_guinea.py', 'add_guineabissau.py',
            'add_haiti.py', 'add_honduras.py', 'add_india.py', 'add_iran.py',
            'add_iraq.py', 'add_israel.py', 'add_ivorycoast.py', 'add_japan.py',
            'add_kazakhstan.py', 'add_kenya.py', 'add_kiribati.py', 'add_kuwait.py',
            'add_lesotho.py', 'add_liberia.py', 'add_libya.py', 'add_liechtenstein.py',
            'add_macau.py', 'add_madagascar.py', 'add_malawi.py', 'add_maldives.py',
            'add_mali.py', 'add_marshallislands.py', 'add_mauritania.py', 'add_mauritius.py',
            'add_micronesia.py', 'add_monaco.py', 'add_mongolia.py', 'add_myanmar.py',
            'add_namibia.py', 'add_nauru.py', 'add_nepal.py', 'add_oman.py',
            'add_palau.py', 'add_papuanewguinea.py', 'add_qatar.py',
            'add_republicofcongo.py', 'add_republicofkorea.py', 'add_rwanda.py',
            'add_saintkittsandnevis.py', 'add_saintlucian.py', 'add_saintvincentandthegrenadines.py',
            'add_samoa.py', 'add_sanmarino.py', 'add_saotomeandprincipe.py',
            'add_senegal.py', 'add_seychelles.py', 'add_sierraleone.py',
            'add_solomonislands.py', 'add_somali.py', 'add_southafrica.py',
            'add_southsudan.py', 'add_srilanka.py', 'add_sudan.py',
            'add_syria.py', 'add_tajikistan.py', 'add_tanzania.py',
            'add_timorleste.py', 'add_togo.py', 'add_tonga.py', 'add_turkmenistan.py',
            'add_tuvalu.py', 'add_uganda.py', 'add_ukraine.py', 'add_uk.py',
            'add_uzbekistan.py', 'add_vanuatu.py', 'add_vatican.py', 'add_venezuela.py',
            'add_vietnam.py', 'add_yemen.py', 'add_zambia.py', 'add_zimbabwe.py',
        ],
    },
    5: {
        'name': 'VOLATILE/IRREGULAR',
        'schedule': 'Quarterly or as-needed',
        'countries': [],  # Empty - India & Middle East; manual investigation needed
    },
}

def analyze_failure_with_haiku(script):
    """Use Claude Haiku to suggest fix for failed script"""
    try:
        client = anthropic.Anthropic()
        prompt = f"Script '{script}' failed. What's the most likely cause in 1 line? (authentication issue, missing data, API error, etc.)"

        message = client.messages.create(
            model="claude-haiku-4.5-20251001",
            max_tokens=50,
            messages=[{"role": "user", "content": prompt}]
        )
        return message.content[0].text
    except:
        return "Unknown issue"

def generate_execution_summary(total, passed, failed):
    """Use Claude Haiku to generate execution summary"""
    try:
        client = anthropic.Anthropic()
        prompt = f"""Summarize in 2 lines (under 30 words):
Total scripts: {total}
Successful: {passed}
Failed: {failed}

Format: [STATUS] brief assessment"""

        message = client.messages.create(
            model="claude-haiku-4.5-20251001",
            max_tokens=50,
            messages=[{"role": "user", "content": prompt}]
        )
        return message.content[0].text
    except:
        return f"[COMPLETE] {passed}/{total} scripts executed successfully"

def run(script, script_num, total):
    path = os.path.join(BASE_DIR, script)
    print(f"\n[{script_num}/{total}] Running: {script}...", end=' ', flush=True)
    result = subprocess.run([sys.executable, path], capture_output=True, text=True)
    if result.returncode != 0:
        print(f"❌")
        analysis = analyze_failure_with_haiku(script)
        print(f"       Error: {analysis}")
        return False
    else:
        print(f"✅")
        return True

if __name__ == '__main__':
    # Determine batch to run
    batch_num = None
    if len(sys.argv) > 1:
        try:
            batch_num = int(sys.argv[1])
            if batch_num not in BATCHES:
                print(f"❌ Invalid batch: {batch_num}. Must be 1-5.")
                sys.exit(1)
        except ValueError:
            print(f"❌ Invalid batch number: {sys.argv[1]}")
            sys.exit(1)

    # Select scripts to run
    if batch_num:
        scripts_to_run = BATCHES[batch_num]['countries']
        batch_name = BATCHES[batch_num]['name']
        batch_schedule = BATCHES[batch_num]['schedule']
        header = f"BATCH {batch_num}: {batch_name}"
    else:
        scripts_to_run = SCRIPTS
        header = "POPULATING ALL 196+ COUNTRY SHEETS"

    print(f"\n{'='*60}")
    print(f"{header}")
    if batch_num:
        print(f"Schedule: {batch_schedule}")
    print(f"Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"Countries: {len(scripts_to_run)}")
    print('='*60)

    passed = 0
    failed = 0
    failed_scripts = []

    for i, script in enumerate(scripts_to_run, 1):
        if run(script, i, len(scripts_to_run)):
            passed += 1
        else:
            failed += 1
            failed_scripts.append(script)

    summary = generate_execution_summary(len(scripts_to_run), passed, failed)

    print(f"\n{'='*60}")
    print(f"EXECUTION SUMMARY")
    print('='*60)
    print(f"✅ Successful:  {passed}/{len(scripts_to_run)}")
    print(f"❌ Failed:      {failed}/{len(scripts_to_run)}")
    print(f"\n🤖 Haiku Assessment:\n{summary}")

    if failed_scripts:
        print(f"\nFailed scripts (retry these manually):")
        for script in failed_scripts[:10]:
            print(f"  - {script}")

    print(f"\nCompleted: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print('='*60)
