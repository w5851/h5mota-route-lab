// Splice real openings into a stronger ending. The shop planner and the
// movement DP replay the entire splice, including both sides of each join.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace {
using namespace focused;

Order readCorpusLine(istringstream& row) {
    Order plan;
    int action, heals=0;
    bool shopping=false;
    while(row>>action) {
        if(action<0 || action>=NT)throw runtime_error("invalid corpus action");
        if(action>=450) {
            shopping=true;
            heals+=(action>=546);
        } else {
            if(shopping)plan.push_back(heals>=7?ALL:-1-heals);
            shopping=false;
            heals=0;
            plan.push_back(action);
        }
    }
    if(plan.empty() || plan.back()!=BOSS)throw runtime_error("unfinished corpus entry");
    return plan;
}

Order splice(const Order& donor,const Order& reference,int donorCut,int refCut,int option) {
    bool done[450]={}, missing[450]={};
    Order merged(donor.begin(),donor.begin()+donorCut);
    for(int action:merged)if(action>=0)done[action]=true;
    for(int i=0;i<refCut;i++) {
        int id=reference[i];
        if(id<0 || done[id])continue;
        int type=gtype[id];
        bool required=(type>=8 && type<=11) || type==20 || type==21 || (type>=30 && type<=33);
        missing[id]=required || option==0 || (option==1 && (type<4 || type>6));
    }
    Order tail;
    for(size_t i=refCut;i<reference.size();i++) {
        int id=reference[i];
        if(id<0 || !done[id])tail.push_back(id);
    }
    // Restore activities left out of the opening next to the first surviving
    // activity that followed them in the donor's own continuation.
    int anchor=BOSS;
    for(int i=int(donor.size())-2;i>=donorCut;i--) {
        int id=donor[i];
        if(id<0)continue;
        if(missing[id]) {
            insertBefore(tail,{id},anchor);
            missing[id]=false;
            anchor=id;
        } else if(indexOf(tail,id)!=int(tail.size()))anchor=id;
    }
    for(int id:reference)if(id>=0 && missing[id]) {
        int closest=BOSS,dist=INT_MAX;
        for(int action:tail)if(action>=0 && action!=BOSS) {
            int d=manh(gc[action],gc[id]);
            if(d<dist) {dist=d;closest=action;}
        }
        insertBefore(tail,{id},closest);
    }
    merged.insert(merged.end(),tail.begin(),tail.end());
    return merged;
}

struct Family {
    Choice champion, current;
    int visits=0;
};
struct Split {
    int redAttack=0, coinGold=0, firstVampire=0, lastVampire=0, beforeEast=0;
    bool operator<(const Split& rhs)const {
        return tie(redAttack,coinGold,firstVampire,lastVampire,beforeEast)<
               tie(rhs.redAttack,rhs.coinGold,rhs.firstVampire,rhs.lastVampire,rhs.beforeEast);
    }
};
Split describe(const Order& p) {
    Split result;
    int atk=10;
    bool coin=false, east=false;
    for(int id:p) {
        if(id<0)continue;
        int t=gtype[id];
        if(t==8)atk++;if(t==10)atk+=5;
        if(id==128)result.redAttack=atk;
        if(id==104)east=true;
        if(id==220)coin=true;
        if(t>=22&&t<=33&&!coin)result.coinGold+=mnReward[t];
        if(t==26){
            if(!result.firstVampire)result.firstVampire=id;
            result.lastVampire=id;
            if(id==21)result.beforeEast=!east;
        }
    }
    return result;
}
void exploreFamilies(vector<Order>& donors,const Order& root,int seconds,int seed) {
    rng.seed(seed);
    map<Split,Family> families;
    auto add=[&](const Order& p) {
        auto t=evaluatePlan(p);
        if(!t.reached)return;
        auto [it,fresh]=families.try_emplace(describe(p));
        auto& f=it->second;
        if(fresh||t.hp>f.champion.trial.hp){f.champion={p,t};if(fresh)f.current=f.champion;}
    };
    add(root);
    for(const auto& donor:donors) {
        add(donor);
        for(int id:{128,220,126,86,150,96,104,38,21,36}) {
            int d=indexOf(donor,id),r=indexOf(root,id);
            if(d==int(donor.size())||r==int(root.size()))continue;
            for(int option=0;option<=1;option++) {
                add(splice(donor,root,d+1,r+1,option));
                add(splice(root,donor,r+1,d+1,option));
            }
        }
    }
    vector<Family*> bank;
    for(auto& [key,f]:families)bank.push_back(&f);
    sort(bank.begin(),bank.end(),[](const Family* a,const Family* b){return a->champion.trial.hp>b->champion.trial.hp;});
    if(bank.empty())throw runtime_error("no fully reconstructed families");
    auto start=Clock::now(), last=start;
    auto elapsed=[&]{return int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count());};
    auto save=[&] {
        ofstream table(output/"families.tsv");
        table<<"red_attack\tgold_precoin\tfirst_vampire\tlast_vampire\t21_before_104\tfinal_hp\tepochs\n";
        for(const auto& [key,f]:families) {
            table<<key.redAttack<<'\t'<<key.coinGold<<'\t'<<key.firstVampire<<'\t'<<key.lastVampire
                 <<'\t'<<key.beforeEast<<'\t'<<f.champion.trial.hp<<'\t'<<f.visits<<'\n';
        }
    };
    save();
    while(elapsed()<seconds) {
        int n=bank.size(),select=ri(100);
        Family& f=*bank[select<32?ri(min(n,4)):select<68?ri(min(n,16)):ri(n)];
        auto key=describe(f.champion.plan);
        f.current=f.champion;
        for(int i=0;i<7200;i++) {
            auto p=f.current.plan;
            if(ri(100)<58)adjustment(p);
            else if(ri(4))localMove(p,ri(2));
            else regionalMove(p,ri(2));
            if(ri(9)==0)adjustment(p);
            if(p==f.current.plan)continue;
            auto next=describe(p);
            if(next<key||key<next)continue;
            proposals++;
            auto t=evaluatePlan(p);
            if(!t.reached)continue;
            if(t.hp>f.champion.trial.hp)f.champion={p,t};
            double temp=(155.+(f.visits%3)*80.)*pow(.02,i/7200.);
            if(t.value>=f.current.trial.value||ri(100000)<100000.*exp((t.value-f.current.trial.value)/temp))f.current={move(p),t};
        }
        f.visits++;
        if(Clock::now()-last>chrono::seconds(15)){save();publishStatus("running",elapsed());last=Clock::now();}
    }
    save();
    int j=0;
    for(const auto& [key,f]:families) {
        Order seq;int left=0,debt=0;
        if(!expand(f.champion.plan,seq,left,debt))throw runtime_error("lost family");
        auto r=realSolve(seq,(output/("family-"+to_string(++j))).string());
        if(!r.complete||r.score!=f.champion.trial.hp)throw runtime_error("inconsistent family score");
    }
    publishStatus("finished",elapsed());
}

int runMix(int argc,char** argv) {
    if(argc!=4&&argc!=6)throw runtime_error("recombine.exe reference_ledger corpus.txt new_output_dir [family_seconds seed]");
    init();
    loadbase();
    output=argv[3];
    if(!filesystem::create_directory(output))throw runtime_error("output directory exists");
    ifstream corpus(argv[2]);
    if(!corpus)throw runtime_error("corpus missing");
    const auto root=compress(argv[1]);
    evaluatePlan(root);
    if(record<=-INF)throw runtime_error("reference did not reconstruct");
    vector<Order> donors;
    string line;
    while(getline(corpus,line)) {
        istringstream row(line);
        int score;
        if(row>>score)donors.push_back(readCorpusLine(row));
    }
    if(argc==6){exploreFamilies(donors,root,stoi(argv[4]),stoi(argv[5]));return 0;}
    auto start=Clock::now();
    auto elapsed=[&]{return int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count());};
    for(int pass=0;pass<2;pass++) {
        const Order reference=incumbent;
        for(const auto& donor:donors) {
            for(int anchor:{145,185,138,108,15,1,93,94,84,98,128,220,126,86,198,150,96,159,89,104,58,29,25,38,21,49,36,8}) {
                auto a=indexOf(donor,anchor),b=indexOf(reference,anchor);
                if(a==int(donor.size()) || b==int(reference.size()))continue;
                for(int option=0;option<3;option++) {
                    evaluatePlan(splice(donor,reference,a+1,b+1,option));
                    proposals++;
                }
            }
            if((proposals%100)<85)publishStatus("running",elapsed());
        }
        if(incumbent==reference)break;
    }
    publishStatus("finished",elapsed());
    return 0;
}
}
int main(int argc,char** argv) {
    try{return runMix(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
