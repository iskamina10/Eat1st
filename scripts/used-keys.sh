grep -rhoE "t\(\"[A-Za-z0-9_.]+\"|t\(t?\(?\"[a-z]+\.[a-z_.]*\"" js | sed -E 's/^t\(("|t\(\")//; s/"$//' | sort -u
